# ColdBill: usage billing for the cold chain

**Make it Count buildathon (Stripe x The Product Folks), Usage-Based track**

## The problem
Importers of temperature-sensitive cargo (seafood, grapes, flowers) cannot see what happened in transit, yet they pay full price for goods that may have warmed up. Exporters, on the other side, cannot easily prove that cargo stayed cold. Both sides argue over invoices with no shared evidence.

## The product
ColdBill bills per shipment-day. Each of a shipment's five days is classified from raw logger readings against a 2.0–8.0 °C range. In-range days are billed at the full rate ($40); out-of-range days at a discount ($10). Every invoice links to a public evidence page and carries a SHA-256 hash of the logger data. If a day is disputed and the re-verified readings show it was out of range, the charge is reversed with a $30 credit note.

## Stripe features used
- **Billing Meters**: two meters (in-range and out-of-range days), one meter event per classified day, with identifiers for deduplication.
- **Usage-based prices** on a subscription with `send_invoice` collection.
- **Invoice preview** (`Invoice.create_preview`) before billing closes.
- **Finalize** of the invoice, with the evidence URL and SHA-256 hash stored in invoice metadata.
- **Credit notes** for upheld disputes.
- **Webhooks** with signature verification and idempotent event handling (`invoice.finalized`, `invoice.paid`, `credit_note.created`, `invoice.payment_failed`). A replay button demonstrates that duplicate events are ignored.
- Idempotency keys on create calls.

## Demo flow
1. Create a shipment (clean, excursion or gap scenario).
2. **Bill** it: days are classified and meter events are sent.
3. Review the invoice preview, then **Finalize**.
4. On the gap shipment, **dispute** day 4: the logger backfill arrives, the day flips to out of range, and a credit note is issued.
5. Pay the invoice; the `invoice.paid` webhook closes the shipment and the UI shows it as paid.

Everything runs in **Stripe test mode**. Logger data is simulated.

## Team
Nikhil and Rithvik.

## Live
- App: https://cold-bill.vercel.app
- API: https://coldbill-api.onrender.com (free plan: it may need about 80 seconds to wake and re-seed)
- Code: https://github.com/nikhil-0420/cold-bill
