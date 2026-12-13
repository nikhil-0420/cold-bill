"""Stripe integration layer for ColdBill (test mode only)."""

import time
import uuid
from dataclasses import dataclass
from typing import Optional

import stripe

from evidence import get_public_base_url
from models import CreditNote, InvoiceLine, InvoiceView, Shipment

RUN_ID = uuid.uuid4().hex[:6]

IN_RANGE_CENTS = 4000
OUT_OF_RANGE_CENTS = 1000
DISPUTE_CREDIT_CENTS = 3000

IN_RANGE_EVENT = "coldbill_in_range_days"
OUT_OF_RANGE_EVENT = "coldbill_out_of_range_days"
PRODUCT_NAME = "ColdBill Shipment-Day"


@dataclass
class CatalogIds:
    product_id: str
    meter_in_id: str
    meter_out_id: str
    price_in_id: str
    price_out_id: str


_catalog: Optional[CatalogIds] = None
_preview_cache: dict[str, InvoiceView] = {}


def _ensure_catalog() -> CatalogIds:
    """Lazily find or create the ColdBill Product, 2 Billing Meters, and 2 Metered Prices."""
    global _catalog
    if _catalog is not None:
        return _catalog

    # 1. Product
    products = stripe.Product.list(active=True, limit=50)
    product = next((p for p in products.data if p.name == PRODUCT_NAME), None)
    if product is None:
        product = stripe.Product.create(
            name=PRODUCT_NAME,
            idempotency_key="coldbill-catalog-product-v1",
        )

    # 2. Meters
    meters = stripe.billing.Meter.list(status="active", limit=100)
    meter_in = next((m for m in meters.data if m.event_name == IN_RANGE_EVENT), None)
    if meter_in is None:
        meter_in = stripe.billing.Meter.create(
            display_name="ColdBill In-Range Days",
            event_name=IN_RANGE_EVENT,
            default_aggregation={"formula": "sum"},
            value_settings={"event_payload_key": "value"},
            customer_mapping={"type": "by_id", "event_payload_key": "stripe_customer_id"},
            idempotency_key="coldbill-catalog-meter-in-v1",
        )

    meter_out = next((m for m in meters.data if m.event_name == OUT_OF_RANGE_EVENT), None)
    if meter_out is None:
        meter_out = stripe.billing.Meter.create(
            display_name="ColdBill Out-of-Range Days",
            event_name=OUT_OF_RANGE_EVENT,
            default_aggregation={"formula": "sum"},
            value_settings={"event_payload_key": "value"},
            customer_mapping={"type": "by_id", "event_payload_key": "stripe_customer_id"},
            idempotency_key="coldbill-catalog-meter-out-v1",
        )

    # 3. Metered Prices
    prices = stripe.Price.list(product=product.id, active=True, limit=50)
    price_in = next(
        (
            p
            for p in prices.data
            if p.unit_amount == IN_RANGE_CENTS
            and p.recurring
            and getattr(p.recurring, "meter", None) == meter_in.id
        ),
        None,
    )
    if price_in is None:
        price_in = stripe.Price.create(
            product=product.id,
            currency="usd",
            unit_amount=IN_RANGE_CENTS,
            recurring={
                "interval": "month",
                "usage_type": "metered",
                "meter": meter_in.id,
            },
            idempotency_key="coldbill-catalog-price-in-v1",
        )

    price_out = next(
        (
            p
            for p in prices.data
            if p.unit_amount == OUT_OF_RANGE_CENTS
            and p.recurring
            and getattr(p.recurring, "meter", None) == meter_out.id
        ),
        None,
    )
    if price_out is None:
        price_out = stripe.Price.create(
            product=product.id,
            currency="usd",
            unit_amount=OUT_OF_RANGE_CENTS,
            recurring={
                "interval": "month",
                "usage_type": "metered",
                "meter": meter_out.id,
            },
            idempotency_key="coldbill-catalog-price-out-v1",
        )

    _catalog = CatalogIds(
        product_id=product.id,
        meter_in_id=meter_in.id,
        meter_out_id=meter_out.id,
        price_in_id=price_in.id,
        price_out_id=price_out.id,
    )
    return _catalog


def create_customer_and_subscription(shipment: Shipment) -> tuple[str, str]:
    """Create a Stripe Customer (with export-compliant billing address) and send_invoice Subscription."""
    cat = _ensure_catalog()
    customer_id = shipment.stripe.customer_id
    if not customer_id:
        customer = stripe.Customer.create(
            name=f"Importer for {shipment.name}",
            email=f"importer+{shipment.id}@coldbill.example.com",
            address={
                "line1": "123 Harbor Way",
                "city": "Boston",
                "state": "MA",
                "postal_code": "02110",
                "country": "US",
            },
            metadata={"shipment_id": shipment.id},
            idempotency_key=f"cust-{RUN_ID}-{shipment.id}",
        )
        customer_id = customer.id

    subscription_id = shipment.stripe.subscription_id
    if not subscription_id:
        subscription = stripe.Subscription.create(
            customer=customer_id,
            items=[{"price": cat.price_in_id}, {"price": cat.price_out_id}],
            collection_method="send_invoice",
            days_until_due=30,
            metadata={"shipment_id": shipment.id},
            idempotency_key=f"sub-{RUN_ID}-{shipment.id}",
        )
        subscription_id = subscription.id
    return customer_id, subscription_id


def send_day_meter_event(
    shipment_id: str,
    customer_id: str,
    day_num: int,
    billed_as: str,
) -> str:
    """Send a single meter event for a classified shipment-day."""
    _ensure_catalog()
    event_name = IN_RANGE_EVENT if billed_as == "in_range" else OUT_OF_RANGE_EVENT
    identifier = f"{shipment_id}-d{day_num}-{billed_as}"
    ev = stripe.billing.MeterEvent.create(
        event_name=event_name,
        payload={
            "stripe_customer_id": customer_id,
            "value": "1",
        },
        identifier=identifier,
        timestamp=int(time.time()),
        idempotency_key=f"me-{RUN_ID}-{identifier}",
    )
    return ev.identifier


def _expected_lines_from_shipment(shipment: Shipment) -> tuple[list[InvoiceLine], int]:
    in_count = sum(1 for d in shipment.days if d.billed_as == "in_range")
    out_count = sum(1 for d in shipment.days if d.billed_as == "out_of_range")
    lines: list[InvoiceLine] = []
    if in_count > 0:
        lines.append(
            InvoiceLine(
                description="Shipment-Day (In Range)",
                quantity=in_count,
                unit_amount_cents=IN_RANGE_CENTS,
                amount_cents=in_count * IN_RANGE_CENTS,
            )
        )
    if out_count > 0:
        lines.append(
            InvoiceLine(
                description="Shipment-Day (Out of Range)",
                quantity=out_count,
                unit_amount_cents=OUT_OF_RANGE_CENTS,
                amount_cents=out_count * OUT_OF_RANGE_CENTS,
            )
        )
    total = in_count * IN_RANGE_CENTS + out_count * OUT_OF_RANGE_CENTS
    return lines, total


def _map_stripe_lines(stripe_inv: stripe.Invoice) -> list[InvoiceLine]:
    lines: list[InvoiceLine] = []
    for item in stripe_inv.lines.data:
        qty = int(item.quantity or 0)
        amount = int(item.amount or 0)
        unit = amount // qty if qty > 0 else amount
        lines.append(
            InvoiceLine(
                description=item.description or "ColdBill Shipment-Day",
                quantity=qty,
                unit_amount_cents=unit,
                amount_cents=amount,
            )
        )
    return lines


def get_invoice_preview(shipment: Shipment, credit_notes: list[CreditNote]) -> InvoiceView:
    """Return InvoiceView for a billed, invoiced, or closed shipment."""
    evidence_url = f"{get_public_base_url()}/evidence/{shipment.id}"

    if shipment.stripe.invoice_id:
        inv = stripe.Invoice.retrieve(shipment.stripe.invoice_id)
        status = inv.status if inv.status in ("open", "paid", "void") else "open"
        return InvoiceView(
            status=status,
            lines=_map_stripe_lines(inv),
            total_cents=int(inv.total),
            amount_due_cents=int(inv.amount_due),
            credit_notes=credit_notes,
            hosted_invoice_url=inv.hosted_invoice_url,
            evidence_url=evidence_url,
        )

    if shipment.id in _preview_cache:
        print(f"PREVIEW FROM STRIPE shipment={shipment.id}")
        return _preview_cache[shipment.id]

    preview = stripe.Invoice.create_preview(
        customer=shipment.stripe.customer_id,
        subscription=shipment.stripe.subscription_id,
    )
    expected_lines, expected_total = _expected_lines_from_shipment(shipment)

    # Stripe meter aggregation is async (~30-45s). Use Stripe's lines once aggregated,
    # otherwise return the classified day breakdown so the preview never shows $0.00.
    if int(preview.total) >= expected_total and expected_total > 0:
        print(f"PREVIEW FROM STRIPE shipment={shipment.id}")
        view = InvoiceView(
            status="preview",
            lines=_map_stripe_lines(preview),
            total_cents=int(preview.total),
            amount_due_cents=int(preview.amount_due),
            credit_notes=credit_notes,
            hosted_invoice_url=None,
            evidence_url=evidence_url,
        )
        _preview_cache[shipment.id] = view
        return view

    print(f"PREVIEW FALLBACK shipment={shipment.id}")
    return InvoiceView(
        status="preview",
        lines=expected_lines,
        total_cents=expected_total,
        amount_due_cents=expected_total,
        credit_notes=credit_notes,
        hosted_invoice_url=None,
        evidence_url=evidence_url,
    )


def finalize_shipment_invoice(
    shipment: Shipment,
    credit_notes: list[CreditNote],
    evidence_sha256: str = "",
) -> tuple[InvoiceView, str]:
    """Wait briefly for meter aggregation if needed, bill now, attach evidence, and finalize."""
    evidence_url = f"{get_public_base_url()}/evidence/{shipment.id}"
    if shipment.stripe.invoice_id:
        existing_inv = stripe.Invoice.retrieve(shipment.stripe.invoice_id)
        if evidence_sha256 and not (existing_inv.metadata and existing_inv.metadata.get("evidence_sha256")):
            try:
                stripe.Invoice.modify(
                    existing_inv.id,
                    metadata={
                        "evidence_url": evidence_url,
                        "evidence_sha256": evidence_sha256,
                        "shipment_id": shipment.id,
                    },
                )
            except stripe.StripeError as exc:
                print(f"[stripe] Could not update metadata on finalized invoice {existing_inv.id}: {exc}")
        status = existing_inv.status if existing_inv.status in ("open", "paid", "void") else "open"
        return (
            InvoiceView(
                status=status,
                lines=_map_stripe_lines(existing_inv),
                total_cents=int(existing_inv.total),
                amount_due_cents=int(existing_inv.amount_due),
                credit_notes=credit_notes,
                hosted_invoice_url=existing_inv.hosted_invoice_url,
                evidence_url=evidence_url,
            ),
            existing_inv.id,
        )

    _, expected_total = _expected_lines_from_shipment(shipment)

    # Poll Invoice.create_preview so meter events are aggregated before invoicing
    for _ in range(30):
        preview = stripe.Invoice.create_preview(
            customer=shipment.stripe.customer_id,
            subscription=shipment.stripe.subscription_id,
        )
        if int(preview.total) >= expected_total:
            break
        time.sleep(2)

    canceled_sub = stripe.Subscription.cancel(
        shipment.stripe.subscription_id,
        invoice_now=True,
        idempotency_key=f"fin-cancel-{RUN_ID}-{shipment.id}",
    )
    draft_inv_id = canceled_sub.latest_invoice

    stripe.Invoice.modify(
        draft_inv_id,
        description=f"Cold-chain shipment billing for {shipment.name} ({shipment.id})",
        metadata={
            "evidence_url": evidence_url,
            "evidence_sha256": evidence_sha256,
            "shipment_id": shipment.id,
        },
        footer=f"Cold-chain logger evidence: {evidence_url} (SHA-256: {evidence_sha256[:16]}...)",
        idempotency_key=f"fin-mod-{RUN_ID}-{shipment.id}",
    )
    final_inv = stripe.Invoice.finalize_invoice(
        draft_inv_id,
        idempotency_key=f"fin-inv-{RUN_ID}-{shipment.id}",
    )

    view = InvoiceView(
        status="open",
        lines=_map_stripe_lines(final_inv),
        total_cents=int(final_inv.total),
        amount_due_cents=int(final_inv.amount_due),
        credit_notes=credit_notes,
        hosted_invoice_url=final_inv.hosted_invoice_url,
        evidence_url=evidence_url,
    )
    return view, final_inv.id


def issue_dispute_credit_note(
    shipment: Shipment,
    day_num: int,
    reason_text: str,
) -> CreditNote:
    """Issue a $30.00 Stripe CreditNote on the finalized invoice for an upheld day dispute."""
    inv = stripe.Invoice.retrieve(shipment.stripe.invoice_id)
    kwargs: dict = {
        "invoice": shipment.stripe.invoice_id,
        "amount": DISPUTE_CREDIT_CENTS,
        "reason": "product_unsatisfactory",
        "memo": f"Day {day_num} dispute upheld: {reason_text}",
        "metadata": {"shipment_id": shipment.id, "day": str(day_num)},
        "idempotency_key": f"cn-{RUN_ID}-{shipment.id}-d{day_num}",
    }
    if inv.status == "paid":
        if int(inv.amount_paid or 0) >= DISPUTE_CREDIT_CENTS:
            kwargs["refund_amount"] = DISPUTE_CREDIT_CENTS
        else:
            kwargs["credit_amount"] = DISPUTE_CREDIT_CENTS
    cn = stripe.CreditNote.create(**kwargs)
    return CreditNote(
        id=cn.id,
        amount_cents=int(cn.amount),
        reason=reason_text,
    )
