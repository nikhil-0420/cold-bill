"""ColdBill FastAPI backend."""

import os
from pathlib import Path

import stripe
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from models import CreateShipmentRequest, InvoiceView, ReadingsResponse, Shipment
from readings import SAFE_MAX, SAFE_MIN, classify_day
from store import store
from stripe_service import (
    create_customer_and_subscription,
    finalize_shipment_invoice,
    get_invoice_preview,
    send_day_meter_event,
)

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

stripe_key = os.getenv("STRIPE_SECRET_KEY", "")
if stripe_key and stripe_key.startswith("sk_test_"):
    stripe.api_key = stripe_key


class ApiError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        self.status_code = status_code
        self.message = message


app = FastAPI(title="ColdBill API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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
        view, invoice_id = finalize_shipment_invoice(shipment, store.credit_notes[shipment_id])
    except stripe.StripeError as exc:
        raise ApiError(502, f"Stripe finalize failed: {exc.user_message or str(exc)}") from exc

    shipment.stripe.invoice_id = invoice_id
    shipment.stripe.hosted_invoice_url = view.hosted_invoice_url
    shipment.status = "invoiced"
    return view


app.include_router(api)
