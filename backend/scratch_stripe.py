"""Sandbox exploration script (M0) to verify Stripe Billing Meters, metered prices,
send_invoice subscription, meter events, invoice preview, finalize, and credit note.

Loads STRIPE_SECRET_KEY from ../.env (one level above backend/). Never logs the key.
"""

import os
import time
import uuid
from pathlib import Path

import stripe
from dotenv import load_dotenv

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

api_key = os.getenv("STRIPE_SECRET_KEY", "")
if not api_key or api_key == "sk_test_xxx" or not api_key.startswith("sk_test_"):
    raise SystemExit(
        f"Missing valid test STRIPE_SECRET_KEY in {ENV_PATH}. "
        "Please add a real sk_test_... key to .env before running."
    )

stripe.api_key = api_key
run_id = uuid.uuid4().hex[:8]


def main() -> None:
    print(f"[M0] Starting Stripe sandbox check (run_id={run_id})")

    # 1. Product
    product = stripe.Product.create(
        name=f"ColdBill Shipment Day ({run_id})",
        idempotency_key=f"m0-prod-{run_id}",
    )
    print(f"[1] Product created: {product.id}")

    # 2. Billing Meters
    meter_in = stripe.billing.Meter.create(
        display_name=f"In Range Days ({run_id})",
        event_name=f"in_range_days_{run_id}",
        default_aggregation={"formula": "sum"},
        value_settings={"event_payload_key": "value"},
        customer_mapping={
            "type": "by_id",
            "event_payload_key": "stripe_customer_id",
        },
        idempotency_key=f"m0-meter-in-{run_id}",
    )
    meter_out = stripe.billing.Meter.create(
        display_name=f"Out of Range Days ({run_id})",
        event_name=f"out_of_range_days_{run_id}",
        default_aggregation={"formula": "sum"},
        value_settings={"event_payload_key": "value"},
        customer_mapping={
            "type": "by_id",
            "event_payload_key": "stripe_customer_id",
        },
        idempotency_key=f"m0-meter-out-{run_id}",
    )
    print(f"[2] Meters created: in={meter_in.id}, out={meter_out.id}")

    # 3. Metered Prices (40.00 USD and 10.00 USD)
    price_in = stripe.Price.create(
        product=product.id,
        currency="usd",
        unit_amount=4000,
        recurring={
            "interval": "month",
            "usage_type": "metered",
            "meter": meter_in.id,
        },
        idempotency_key=f"m0-price-in-{run_id}",
    )
    price_out = stripe.Price.create(
        product=product.id,
        currency="usd",
        unit_amount=1000,
        recurring={
            "interval": "month",
            "usage_type": "metered",
            "meter": meter_out.id,
        },
        idempotency_key=f"m0-price-out-{run_id}",
    )
    print(f"[3] Prices created: in={price_in.id}, out={price_out.id}")

    # 4. Customer
    customer = stripe.Customer.create(
        name=f"Demo Importer ({run_id})",
        email=f"importer+{run_id}@example.com",
        address={
            "line1": "123 Harbor Way",
            "city": "Boston",
            "state": "MA",
            "postal_code": "02110",
            "country": "US",
        },
        idempotency_key=f"m0-cust-{run_id}",
    )
    print(f"[4] Customer created: {customer.id}")

    # 5. Subscription (send_invoice)
    subscription = stripe.Subscription.create(
        customer=customer.id,
        items=[
            {"price": price_in.id},
            {"price": price_out.id},
        ],
        collection_method="send_invoice",
        days_until_due=30,
        idempotency_key=f"m0-sub-{run_id}",
    )
    print(f"[5] Subscription created: {subscription.id} (status={subscription.status})")

    # 6. Meter Events
    now = int(time.time())
    for day in range(1, 5):
        ev = stripe.billing.MeterEvent.create(
            event_name=meter_in.event_name,
            payload={
                "stripe_customer_id": customer.id,
                "value": "1",
            },
            identifier=f"m0-{run_id}-d{day}-in_range",
            timestamp=now,
            idempotency_key=f"m0-me-{run_id}-d{day}",
        )
        print(f"[6] MeterEvent in_range day {day}: {ev.identifier}")

    ev_out = stripe.billing.MeterEvent.create(
        event_name=meter_out.event_name,
        payload={
            "stripe_customer_id": customer.id,
            "value": "1",
        },
        identifier=f"m0-{run_id}-d5-out_of_range",
        timestamp=now,
        idempotency_key=f"m0-me-{run_id}-d5",
    )
    print(f"[6] MeterEvent out_of_range day 5: {ev_out.identifier}")

    # Poll for async meter aggregation in Invoice.create_preview (can lag ~30-60s)
    preview = None
    start_t = time.time()
    for attempt in range(30):
        preview = stripe.Invoice.create_preview(
            customer=customer.id,
            subscription=subscription.id,
        )
        if preview.total > 0:
            elapsed = time.time() - start_t
            print(f"[7] Meter events appeared in preview after {elapsed:.1f}s (attempt {attempt + 1})")
            break
        time.sleep(2)
    else:
        elapsed = time.time() - start_t
        print(f"[7] Preview still total=0 after {elapsed:.1f}s")

    print(
        f"[7] Invoice preview: total={preview.total}, amount_due={preview.amount_due}, "
        f"lines={len(preview.lines.data)}"
    )
    for line in preview.lines.data:
        print(f"    line: desc={line.description!r}, qty={line.quantity}, amount={line.amount}")

    # 8. Bill now via Subscription.cancel(invoice_now=True), attach description/metadata/footer, and finalize
    evidence_url = f"http://localhost:5173/shipments/demo-{run_id}/evidence"
    canceled_sub = stripe.Subscription.cancel(
        subscription.id,
        invoice_now=True,
        idempotency_key=f"m0-sub-cancel-{run_id}",
    )
    draft_inv_id = canceled_sub.latest_invoice
    stripe.Invoice.modify(
        draft_inv_id,
        description=f"Temperature-controlled shipment billing ({run_id})",
        metadata={"evidence_url": evidence_url},
        footer=f"Cold-chain logger evidence: {evidence_url}",
        idempotency_key=f"m0-inv-mod-{run_id}",
    )
    final_inv = stripe.Invoice.finalize_invoice(
        draft_inv_id,
        idempotency_key=f"m0-inv-fin-{run_id}",
    )
    print(
        f"[8] Invoice finalized: {final_inv.id}, status={final_inv.status}, "
        f"total={final_inv.total}, amount_due={final_inv.amount_due}, hosted_url={final_inv.hosted_invoice_url}"
    )

    # 9. Credit Note (for 30.00 USD = 3000 cents)
    if final_inv.amount_due >= 3000:
        cn = stripe.CreditNote.create(
            invoice=final_inv.id,
            amount=3000,
            reason="product_unsatisfactory",
            memo="Day dispute upheld: temperature excursion verified",
            idempotency_key=f"m0-cn-{run_id}",
        )
        print(f"[9] CreditNote created: {cn.id}, amount={cn.amount}")
    else:
        print(
            f"[9] Skipped CreditNote: invoice amount_due={final_inv.amount_due} "
            "(meter events may still be aggregating asynchronously)"
        )


if __name__ == "__main__":
    main()
