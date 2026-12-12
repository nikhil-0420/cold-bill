# Cold-Bill rules for coding agents

- Project: ColdBill. Billing for temperature-controlled shipments: only shipment-days that stayed in range are billed at the full rate.
- Backend: FastAPI (Python), in `backend/`. Frontend: Vite + React, in `frontend/`.
- The API shape is defined in `contract/API.md`. It is the source of truth.
  Never change it yourself. If it's wrong or missing something, stop and tell the human.
- The backend agent may only edit files under `backend/`.
- The frontend agent may only edit files under `frontend/`.
- Stripe secret keys live only in the backend `.env`. Never put them in frontend code.
- Backend runs on port 8000, frontend on port 5173. Do not change ports.
- Stripe test mode only. Use idempotency keys for every create call and for webhook handling.
- Commit small and often on your own branch. Never touch `main`.
- Frontend: build against mock data first (`VITE_USE_MOCK=true`), then switch to the real API.
- No placeholder "TODO" code in the demo path. If something is cut, say so.
