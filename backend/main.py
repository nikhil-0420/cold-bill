"""ColdBill FastAPI backend."""

import os
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

import stripe
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from evidence import (
    hash_shipment,
    render_404_page,
    render_day_evidence_page,
    render_shipment_evidence_page,
)
from models import (
    CreateShipmentRequest,
    DisputeResult,
    InvoiceView,
    ReadingsResponse,
    Shipment,
    WebhookEvent,
)
from readings import SAFE_MAX, SAFE_MIN, classify_day, generate_backfill_day4
from store import store
from stripe_service import (
    create_customer_and_subscription,
    finalize_shipment_invoice,
    get_invoice_preview,
    issue_dispute_credit_note,
    send_day_meter_event,
)

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
BACKEND_ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)
if BACKEND_ENV_PATH.exists():
    load_dotenv(dotenv_path=BACKEND_ENV_PATH, override=True)

stripe_key = os.getenv("STRIPE_SECRET_KEY", "")
if stripe_key and stripe_key.startswith("sk_test_"):
    stripe.api_key = stripe_key


class ApiError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        self.status_code = status_code
        self.message = message


EXPECTED_DEMO_TOTALS: dict[str, int] = {
    "clean": 20000,
    "excursion": 17000,
    "gap": 20000,
}


def _prebill_seeded_shipments() -> None:
    """Background task to pre-bill and pre-finalize the 3 seeded demo shipments."""
    t0 = time.monotonic()
    deadline = t0 + 180.0
    seeded_ids = list(store.shipments.keys())[:3]

    # Fast path on restart when all seeded shipments are already invoiced/closed
    if seeded_ids and all(
        store.shipments[sid].status in ("invoiced", "closed")
        and store.shipments[sid].stripe.invoice_id
        for sid in seeded_ids
    ):
        for sid in seeded_ids:
            shp = store.shipments[sid]
            print(f"[startup] {shp.id} ({shp.scenario}) already {shp.status}; skipping Stripe creation")
        elapsed = round(time.monotonic() - t0, 1)
        print(f"READY FOR DEMO after {elapsed}s")
        return

    # Pass 1: bill all created shipments first so meter events aggregate in parallel
    for shp_id in seeded_ids:
        shp = store.shipments.get(shp_id)
        if not shp:
            continue
        if shp.status == "created":
            try:
                print(f"[startup] Pre-billing {shp.id} ({shp.scenario})...")
                bill_shipment(shp.id)
                print(f"[startup] Pre-billed {shp.id} -> customer={shp.stripe.customer_id}")
            except Exception as exc:
                print(f"[startup] Pre-bill warning for {shp.id}: {exc}")

    # Pass 2: finalize all billed shipments and verify expected totals
    not_ready: dict[str, str] = {}
    for shp_id in seeded_ids:
        shp = store.shipments.get(shp_id)
        if not shp:
            continue
        if time.monotonic() > deadline:
            not_ready[shp_id] = "3-minute warm-up deadline exceeded before finalization"
            continue
        try:
            if shp.status == "billed":
                print(f"[startup] Pre-finalizing {shp.id} ({shp.scenario})...")
                view = finalize_invoice(shp.id)
                print(f"[startup] Pre-finalized {shp.id} -> invoice={shp.stripe.invoice_id} total={view.total_cents}")
            else:
                view = invoice_preview(shp.id)
            expected = EXPECTED_DEMO_TOTALS.get(shp.scenario, 20000)
            if view.total_cents != expected:
                not_ready[shp_id] = f"total_cents={view.total_cents} != expected {expected}"
        except Exception as exc:
            not_ready[shp_id] = str(exc)

    elapsed = round(time.monotonic() - t0, 1)
    if not_ready:
        for sid, reason in not_ready.items():
            shp = store.shipments.get(sid)
            scen = shp.scenario if shp else "unknown"
            print(f"[startup] NOT READY after {elapsed}s: {sid} ({scen}) - {reason}")
    else:
        print(f"READY FOR DEMO after {elapsed}s")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if stripe.api_key:
        thread = threading.Thread(target=_prebill_seeded_shipments, daemon=True)
        thread.start()
    else:
        print("[startup] STRIPE_SECRET_KEY not set; skipping background pre-bill")
    yield


app = FastAPI(title="ColdBill API", lifespan=lifespan)
cors_origins = [
    o.strip().rstrip("/")
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApiError)
async def api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message})


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": str(exc.detail)})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"error": str(exc.errors())})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    print(f"[error] Unhandled exception: {type(exc).__name__}: {exc}")
    return JSONResponse(status_code=500, content={"error": "Internal server error"})


api = APIRouter(prefix="/api")


@api.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@api.get("/shipments", response_model=list[Shipment])
def list_shipments() -> list[Shipment]:
    return list(store.shipments.values())


@api.post("/shipments", response_model=Shipment)
def create_shipment(body: CreateShipmentRequest) -> Shipment:
    return store.create_shipment(body.scenario)


@api.get("/shipments/{shipment_id}", response_model=Shipment)
def get_shipment(shipment_id: str) -> Shipment:
    shipment = store.shipments.get(shipment_id)
    if not shipment:
        raise ApiError(404, f"Unknown shipment: {shipment_id}")
    return shipment


@api.get("/shipments/{shipment_id}/readings", response_model=ReadingsResponse)
def get_shipment_readings(
    shipment_id: str,
    day: int = Query(..., ge=1, le=5),
) -> ReadingsResponse:
    if shipment_id not in store.shipments:
        raise ApiError(404, f"Unknown shipment: {shipment_id}")
    day_readings = store.readings[shipment_id].get(day, [])
    return ReadingsResponse(
        day=day,
        safe_min=SAFE_MIN,
        safe_max=SAFE_MAX,
        readings=day_readings,
    )


def _require_shipment(shipment_id: str) -> Shipment:
    shipment = store.shipments.get(shipment_id)
    if not shipment:
        raise ApiError(404, f"Unknown shipment: {shipment_id}")
    return shipment


@api.post("/shipments/{shipment_id}/bill", response_model=Shipment)
def bill_shipment(shipment_id: str) -> Shipment:
    shipment = _require_shipment(shipment_id)
    if shipment.status != "created":
        raise ApiError(409, f"Cannot bill shipment in status '{shipment.status}'")

    try:
        customer_id, subscription_id = create_customer_and_subscription(shipment)
        for day_obj in shipment.days:
            day_readings = store.readings[shipment_id].get(day_obj.day, [])
            state, out_minutes, count = classify_day(day_readings)
            day_obj.state = state
            day_obj.out_of_range_minutes = out_minutes
            day_obj.readings_count = count
            # Provisional days are billed as in_range until logger syncs
            billed_as = "out_of_range" if state == "out_of_range" else "in_range"
            day_obj.billed_as = billed_as
            send_day_meter_event(shipment.id, customer_id, day_obj.day, billed_as)
    except stripe.StripeError as exc:
        raise ApiError(502, f"Stripe billing failed: {exc.user_message or str(exc)}") from exc

    shipment.stripe.customer_id = customer_id
    shipment.stripe.subscription_id = subscription_id
    shipment.status = "billed"
    store.save()
    return shipment


@api.get("/shipments/{shipment_id}/invoice-preview", response_model=InvoiceView)
def invoice_preview(shipment_id: str) -> InvoiceView:
    shipment = _require_shipment(shipment_id)
    if shipment.status == "created":
        raise ApiError(409, "Shipment must be billed before previewing invoice")

    try:
        return get_invoice_preview(shipment, store.credit_notes[shipment_id])
    except stripe.StripeError as exc:
        raise ApiError(502, f"Stripe invoice preview failed: {exc.user_message or str(exc)}") from exc


@api.post("/shipments/{shipment_id}/finalize", response_model=InvoiceView)
def finalize_invoice(shipment_id: str) -> InvoiceView:
    shipment = _require_shipment(shipment_id)
    if shipment.status != "billed":
        raise ApiError(409, f"Cannot finalize shipment in status '{shipment.status}'")

    try:
        evidence_sha256 = hash_shipment(store.readings[shipment_id])
        view, invoice_id = finalize_shipment_invoice(
            shipment,
            store.credit_notes[shipment_id],
            evidence_sha256=evidence_sha256,
        )
    except stripe.StripeError as exc:
        raise ApiError(502, f"Stripe finalize failed: {exc.user_message or str(exc)}") from exc

    shipment.stripe.invoice_id = invoice_id
    shipment.stripe.hosted_invoice_url = view.hosted_invoice_url
    shipment.status = "invoiced"
    store.save()
    return view


@api.post("/shipments/{shipment_id}/days/{day_num}/dispute", response_model=DisputeResult)
def dispute_day(shipment_id: str, day_num: int) -> DisputeResult:
    shipment = _require_shipment(shipment_id)
    if day_num < 1 or day_num > 5:
        raise ApiError(404, f"Unknown day {day_num} for shipment {shipment_id}")
    if shipment.status == "created":
        raise ApiError(409, "Bill the shipment first")
    if shipment.status == "billed":
        raise ApiError(409, "Finalize the invoice first, then dispute a charge")
    if shipment.status not in ("invoiced", "closed") or not shipment.stripe.invoice_id:
        raise ApiError(409, "Finalize the invoice first, then dispute a charge")

    day_obj = shipment.days[day_num - 1]
    if day_obj.disputed:
        raise ApiError(409, "Day already disputed")

    before = day_obj.state

    # Apply logger backfill for `gap` scenario day 4 when re-verifying
    if shipment.scenario == "gap" and day_num == 4 and len(store.readings[shipment_id][4]) == 0:
        store.original_readings.setdefault(shipment_id, {})[4] = list(
            store.readings[shipment_id][4]
        )
        store.readings[shipment_id][4] = generate_backfill_day4(store.start_dates[shipment_id])

    day_readings = store.readings[shipment_id].get(day_num, [])
    after, out_minutes, count = classify_day(day_readings)

    if day_obj.billed_as == "in_range" and after == "out_of_range":
        reason_text = (
            f"Logger backfill verified {out_minutes} min outside 2.0-8.0 C; "
            "day flipped from in_range to out_of_range."
        )
        try:
            cn = issue_dispute_credit_note(shipment, day_num, reason_text)
        except stripe.StripeError as exc:
            raise ApiError(502, f"Stripe credit note failed: {exc.user_message or str(exc)}") from exc
        day_obj.state = after
        day_obj.out_of_range_minutes = out_minutes
        day_obj.readings_count = count
        day_obj.disputed = True
        store.credit_notes[shipment_id].append(cn)
        store.save()
        return DisputeResult(
            outcome="upheld",
            reason=reason_text,
            day=day_num,
            before=before,
            after=after,
            out_of_range_minutes=out_minutes or 0,
            credit_note=cn,
        )

    day_obj.state = after
    day_obj.out_of_range_minutes = out_minutes
    day_obj.readings_count = count
    day_obj.disputed = True
    store.save()
    reason_text = (
        f"Re-verified raw readings ({out_minutes or 0} min outside 2.0-8.0 C); "
        f"billed state '{day_obj.billed_as}' stands."
    )
    return DisputeResult(
        outcome="rejected",
        reason=reason_text,
        day=day_num,
        before=before,
        after=after,
        out_of_range_minutes=out_minutes or 0,
        credit_note=None,
    )


def _summarize_stripe_event(event_type: str, obj: dict) -> str:
    obj_id = obj.get("id", "")
    if event_type == "invoice.finalized":
        return f"Invoice {obj_id} finalized (amount_due={obj.get('amount_due', 0)} cents)"
    if event_type == "invoice.paid":
        return f"Invoice {obj_id} paid; shipment marked closed"
    if event_type == "credit_note.created":
        return f"Credit note {obj_id} created ({obj.get('amount', 0)} cents)"
    if event_type == "invoice.payment_failed":
        return f"Invoice {obj_id} payment failed"
    return f"Stripe event {event_type} ({obj_id})"


def _handle_stripe_event(event: dict | stripe.Event) -> bool:
    ev = event.to_dict() if hasattr(event, "to_dict") else dict(event)
    event_id = ev["id"]
    event_type = ev["type"]
    obj = ev.get("data", {}).get("object", {})
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    summary = _summarize_stripe_event(event_type, obj)

    if event_id in store.processed_event_ids:
        store.events.append(
            WebhookEvent(
                id=event_id,
                type=event_type,
                received_at=now_iso,
                summary=f"[DUPLICATE] {summary}",
                duplicate=True,
            )
        )
        store.save()
        return True

    store.processed_event_ids.add(event_id)
    store.raw_events[event_id] = ev

    if event_type == "invoice.paid":
        inv_id = obj.get("id")
        for shp in store.shipments.values():
            if shp.stripe.invoice_id == inv_id:
                shp.status = "closed"

    store.events.append(
        WebhookEvent(
            id=event_id,
            type=event_type,
            received_at=now_iso,
            summary=summary,
            duplicate=False,
        )
    )
    store.save()
    return False


@api.get("/events", response_model=list[WebhookEvent])
def list_events() -> list[WebhookEvent]:
    return list(reversed(store.events))


@api.post("/events/{event_id}/replay")
def replay_event(event_id: str) -> dict[str, bool]:
    raw_event = store.raw_events.get(event_id)
    if not raw_event:
        raise ApiError(404, f"Unknown event: {event_id}")
    duplicate = _handle_stripe_event(raw_event)
    return {"duplicate": duplicate}


@api.post("/webhooks/stripe")
async def stripe_webhook(request: Request) -> dict[str, bool]:
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature", "")
    webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET", "")
    if not webhook_secret:
        raise ApiError(500, "STRIPE_WEBHOOK_SECRET is not configured")

    try:
        event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
    except (ValueError, stripe.SignatureVerificationError) as exc:
        raise ApiError(400, f"Invalid Stripe webhook signature: {exc}") from exc

    _handle_stripe_event(event)
    return {"ok": True}


app.include_router(api)


@app.get("/evidence/{shipment_id}", response_class=HTMLResponse)
def evidence_shipment_page(shipment_id: str) -> HTMLResponse:
    shipment = store.shipments.get(shipment_id)
    if not shipment:
        return HTMLResponse(
            content=render_404_page("Shipment Not Found", f"Unknown shipment: {shipment_id}"),
            status_code=404,
        )
    return HTMLResponse(
        content=render_shipment_evidence_page(shipment, store.readings[shipment_id]),
        status_code=200,
    )


@app.get("/evidence/{shipment_id}/{day_num}", response_class=HTMLResponse)
def evidence_day_page(shipment_id: str, day_num: int) -> HTMLResponse:
    shipment = store.shipments.get(shipment_id)
    if not shipment:
        return HTMLResponse(
            content=render_404_page("Shipment Not Found", f"Unknown shipment: {shipment_id}"),
            status_code=404,
        )
    if day_num < 1 or day_num > 5:
        return HTMLResponse(
            content=render_404_page("Day Not Found", f"Invalid day {day_num} for {shipment_id}"),
            status_code=404,
        )
    day_obj = shipment.days[day_num - 1]
    readings = store.readings[shipment_id].get(day_num, [])
    orig = store.original_readings.get(shipment_id, {}).get(day_num)
    if orig is None and shipment.scenario == "gap" and day_num == 4 and day_obj.disputed:
        orig = []
    return HTMLResponse(
        content=render_day_evidence_page(shipment, day_obj, readings, original_readings=orig),
        status_code=200,
    )
