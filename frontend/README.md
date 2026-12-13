# ColdBill Frontend

ColdBill is a usage-based billing dashboard for temperature-controlled shipments.
Only shipment-days that stayed within the 2.0–8.0 °C safe band are billed at the full rate; out-of-range days are discounted, and provisional or disputed days can be re-verified against logger data to issue Stripe credit notes.
It includes per-day temperature charts, Stripe invoice preview/finalization, and a live webhook feed with replay idempotency verification.

## Setup

```bash
npm install
```

## Run

```bash
npm run dev
```

The dev server runs on **port 5173** (`http://localhost:5173`).

## Environment Variables

Copy `.env.example` to `.env` (or edit `.env`) to configure the API mode:

- `VITE_USE_MOCK`: Set to `true` to run against the built-in local mock data store, or `false` to call the live FastAPI backend.
- `VITE_API_URL`: Base URL for the backend API (defaults to `http://localhost:8000/api`).

> **Note:** When `VITE_USE_MOCK=false`, the live API requires the FastAPI backend running on **port 8000**.
