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

`.env` lives one level above `backend/` (at the repository root). Copy `.env.example` to `.env` and fill in your Stripe test-mode keys (`STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`). Never commit `.env`.

## Running the Server

Run from `backend/` (do **not** use `--reload` during demos, as shipment state is stored in memory):

```bash
uvicorn main:app --port 8000
```

## Stripe Webhook Listener

Forward Stripe test webhooks to the backend in a separate terminal:

```bash
stripe listen --forward-to localhost:8000/api/webhooks/stripe
```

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
