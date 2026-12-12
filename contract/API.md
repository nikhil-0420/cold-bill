# API contract (prefix /api)

## Types
Shipment {
  id: string, name: string, scenario: "clean"|"excursion"|"gap",
  status: "created"|"billed"|"invoiced"|"closed",
  days: Day[],
  stripe: { customer_id: string|null, subscription_id: string|null, invoice_id: string|null, hosted_invoice_url: string|null }
}
Day {
  day: 1..5, date: "YYYY-MM-DD",
  state: "in_range"|"out_of_range"|"provisional",
  out_of_range_minutes: number|null, readings_count: number,
  billed_as: "in_range"|"out_of_range"|null,
  disputed: boolean, evidence_url: string
}
Reading { t: ISO string, temp_c: number }
InvoiceLine { description: string, quantity: number, unit_amount_cents: number, amount_cents: number }
CreditNote { id: string, amount_cents: number, reason: string }
InvoiceView {
  status: "preview"|"open"|"paid"|"void",
  lines: InvoiceLine[], total_cents: number, amount_due_cents: number,
  credit_notes: CreditNote[], hosted_invoice_url: string|null, evidence_url: string
}
DisputeResult {
  outcome: "upheld"|"rejected", reason: string,
  day: number, before: Day["state"], after: Day["state"],
  out_of_range_minutes: number, credit_note: CreditNote|null
}
WebhookEvent { id: string, type: string, received_at: ISO string, summary: string, duplicate: boolean }

## Endpoints
GET  /health -> { ok: true }
GET  /shipments -> Shipment[]
POST /shipments  body { scenario } -> Shipment
GET  /shipments/{id} -> Shipment
GET  /shipments/{id}/readings?day=n -> { day, safe_min: 2.0, safe_max: 8.0, readings: Reading[] }
POST /shipments/{id}/bill -> Shipment
GET  /shipments/{id}/invoice-preview -> InvoiceView
POST /shipments/{id}/finalize -> InvoiceView
POST /shipments/{id}/days/{n}/dispute -> DisputeResult
GET  /events -> WebhookEvent[]
POST /events/{id}/replay -> { duplicate: true }
POST /webhooks/stripe -> 200 (Stripe signature verified)

## Errors
All errors: { error: string } with an HTTP status. 404 unknown id, 409 wrong state, 502 Stripe failure.