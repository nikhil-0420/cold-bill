# ColdBill

Billing for temperature-controlled shipments: only shipment-days that stayed in range are billed at the full rate.

## Live deployment

- **Frontend (Vercel):** https://cold-bill.vercel.app
- **Backend (Render):** https://coldbill-api.onrender.com
- **Hosting:** Frontend on Vercel (Vite + React, `frontend/` root directory, auto-deploy on push to `main`). Backend on Render Free plan (FastAPI, `backend/` root directory, `uvicorn main:app --host 0.0.0.0 --port $PORT`, auto-deploy on push to `main`).
- **Stripe:** Runs in **Stripe test mode** only, with a live webhook endpoint at `https://coldbill-api.onrender.com/api/webhooks/stripe` listening for `invoice.finalized`, `invoice.paid`, `credit_note.created`, and `invoice.payment_failed`.
- **Free-plan behaviour:** Render's free plan sleeps after ~15 minutes of inactivity and has no persistent disk. On every sleep, restart, or redeploy, `backend/data/state.json` is lost and the backend re-seeds from scratch (taking ~80 seconds to pre-bill and pre-finalize the 3 demo shipments with fresh Stripe test objects until `READY FOR DEMO` appears in the logs). A GitHub Actions keep-alive workflow (`.github/workflows/keepalive.yml`) pings `/api/health` every 5 minutes, though scheduled workflows can be delayed—open the backend URL manually before going on stage.
- **How to reset the demo:** Trigger a manual deploy or restart the `coldbill-api` service from the Render dashboard (or via `render restart srv-dcf4e6tg1s2s739dnq80`).
