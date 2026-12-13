# ColdBill Backend

FastAPI backend for ColdBill usage-based billing of temperature-controlled shipments.
Classifies 30-minute temperature readings per shipment-day, sends Stripe Billing Meter events, finalizes `send_invoice` invoices with evidence links, and handles day disputes via Stripe credit notes and idempotent webhooks.

## Setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate
pip install -r requirements.txt
```

## Environment Variables

- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` live in `../.env` (one level above `backend/`, copied from `../.env.example`). Never commit `.env`.
- `PUBLIC_BASE_URL` (default `http://localhost:8000`) can be set in `backend/.env` (see `backend/.env.example`) so `evidence_url` links resolve to the hosted backend URL when deployed.

## Running the Server

Run from `backend/` (do **not** use `--reload` during demos):

```bash
cd backend
uvicorn main:app --port 8000
```

## Startup Behaviour, Persistence & Reset

- **Seeding & Pre-billing:** If no saved state exists, startup seeds 3 demo shipments (`clean`, `excursion`, `gap`) and launches a background task to bill and finalize them in Stripe test mode so meter events are already aggregated for the demo.
- **Warm-up Readiness:** Wait for `READY FOR DEMO after <seconds>s` in the console before opening the app (typically ~40–60s on a clean start; instant on restart with an existing `state.json`).
- **Persistence:** State is persisted to `backend/data/state.json` (gitignored via `backend/.gitignore`) and reloaded on restart. Existing Stripe IDs (`customer_id`, `subscription_id`, `invoice_id`) on each shipment are checked before creating anything, so restarts never create duplicate Stripe objects.
- **Reset:** To reset to a fresh set of 3 seeded shipments, stop the server and delete `backend/data/state.json`:
  ```bash
  rm backend/data/state.json
  ```

## Dispute Gating Rules

- Disputes require a finalized invoice (since Stripe credit notes are issued against the invoice):
  - Status `created` -> `409 {"error": "Bill the shipment first"}`
  - Status `billed` -> `409 {"error": "Finalize the invoice first, then dispute a charge"}`
  - Status `invoiced` or `closed` -> allowed (repeat dispute on the same day returns `409 {"error": "Day already disputed"}`).

## Stripe Webhook Listener & Verification

Forward Stripe test webhooks to the backend in a separate terminal:

```bash
stripe listen --events invoice.finalized,invoice.paid,credit_note.created,invoice.payment_failed --forward-to localhost:8000/api/webhooks/stripe
```

To verify webhooks end-to-end:
1. Confirm `STRIPE_WEBHOOK_SECRET` in `../.env` matches `stripe listen --print-secret`.
2. Finalize or pay an invoice (or dispute a day to trigger `credit_note.created`) and check `GET /api/events` for the verified event.
3. Replay an event via `POST /api/events/{id}/replay` or `stripe events resend <event_id>` and confirm `duplicate: true` with no duplicate state change.

## Evidence Pages (outside `/api`, read-only HTML)

- `GET /evidence/{shipment_id}`: Shipment summary page listing all 5 days, state, `billed_as`, out-of-range minutes, reading count, day hashes, and the shipment-level SHA-256 (SHA-256 over the five day hashes joined in order, also stored in Stripe invoice `metadata.evidence_sha256`).
- `GET /evidence/{shipment_id}/{day}`: Day detail page with the full 30-minute readings table, out-of-range highlights, and the deterministic `SHA-256 of canonical JSON of readings` (sorted keys, no whitespace). For disputed `gap` days, both the original empty/provisional log and the backfilled log are shown with their respective hashes.

## Smoke Test

Run `smoke_test.py` (stdlib only) against a running backend:

```bash
cd backend
python smoke_test.py --base http://localhost:8000
```

- Requires the backend running (`uvicorn main:app --port 8000`).
- Takes ~2–3 minutes due to Stripe meter aggregation and invoice finalization.
- The webhook replay check requires `stripe listen` forwarding to be running (otherwise it prints `SKIP` without failing).

## API Routes (prefix `/api`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Health check (`{"ok": true}`) |
| `GET` | `/api/shipments` | List all shipments |
| `POST` | `/api/shipments` | Create a shipment (`{scenario}`) |
| `GET` | `/api/shipments/{id}` | Get a single shipment |
| `GET` | `/api/shipments/{id}/readings?day=n` | Get 30-minute readings for day `n` |
| `POST` | `/api/shipments/{id}/bill` | Classify days and send Stripe meter events |
| `GET` | `/api/shipments/{id}/invoice-preview` | Preview invoice or retrieve finalized invoice |
| `POST` | `/api/shipments/{id}/finalize` | Finalize invoice with evidence metadata and footer |
| `POST` | `/api/shipments/{id}/days/{n}/dispute` | Re-verify day `n` readings and issue credit note if upheld |
| `GET` | `/api/events` | List received webhook events |
| `POST` | `/api/events/{id}/replay` | Replay a stored webhook event (duplicate detection) |
| `POST` | `/api/webhooks/stripe` | Stripe webhook receiver (signature verified) |
