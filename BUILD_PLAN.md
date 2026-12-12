# ColdBill: Build Plan

**One line:** An exporter of temperature-sensitive goods bills foreign importers per shipment-day. Days that stayed in range are billed at the full rate, bad days at a discount, and every charge can be disputed and re-verified against the raw logger data. Disputes that succeed are reversed with a Stripe credit note.

**Track:** Usage-Based (Billing meters, usage-based prices, Invoicing, credit notes, webhooks).
**Customer:** Indian seafood/spice/flower exporters billing importers in the US/EU.
**Team:** two people, two git worktrees, ~3.5 hours.

## Rules
- Test mode only, test cards only. Never use the word "escrow". No Connect, no Radar, no Link.
- One backend (FastAPI, port 8000), one frontend (Vite React, port 5173).
- `contract/API.md` is the only shared surface. Only the human edits it, on `main`.
- Backend agent edits `backend/` only. Frontend agent edits `frontend/` only.
- Stripe secret key lives only in the backend `.env`.
- Run uvicorn WITHOUT `--reload` during the demo (state is in memory, a reload wipes it).

## Business rules (placeholders, pick realistic numbers in the pitch)
- Readings every 30 min (48 per day). Safe range 2.0 to 8.0 C.
- A day is IN_RANGE if at most 2 readings are outside the range (60 min or less), otherwise OUT_OF_RANGE.
- A day with no readings is PROVISIONAL and billed as IN_RANGE until the logger syncs.
- Rates: IN_RANGE 40.00 USD per shipment-day, OUT_OF_RANGE 10.00 USD per shipment-day.
- A day that flips IN_RANGE to OUT_OF_RANGE on re-verification is credited 30.00 USD.

## Demo scenarios (shipments are 5 days)
- `clean`: all 5 days in range.
- `excursion`: day 3 has a 4-hour spike to about 12 C (door left open).
- `gap`: day 4 has no readings at first. A logger backfill (applied during dispute) shows a 3-hour excursion on day 4.

## State machine
Shipment: `created -> billed -> invoiced -> closed`
Day: `in_range | out_of_range | provisional`, plus `disputed` flag.
Dispute outcome: `upheld` (credit note issued) or `rejected` (no change).

## Stripe objects
- 1 Product, 2 meters (`in_range_days`, `out_of_range_days`), 2 metered prices tied to the meters (40.00 and 10.00).
- Per shipment: 1 Customer, 1 Subscription with both prices, `collection_method=send_invoice` so the invoice stays open for disputes.
- Meter events: one per classified day, `identifier = "{shipment_id}-d{n}-{state}"` so replays never double-count.
- Invoice: finalized from the subscription, with metadata and footer carrying the evidence URL.
- Credit note: created on the finalized open invoice when a dispute is upheld.
- Webhooks handled: `invoice.finalized`, `invoice.paid`, `credit_note.created`, `invoice.payment_failed`. Processed event ids are stored, so a replayed event is detected and ignored.
- Do not guess Stripe parameter names. Check the current docs and test each call in a scratch script first.

## Contract (summary, full version in contract/API.md)
Prefix `/api`.
| Method | Path | Returns |
|---|---|---|
| GET | /health | {ok:true} |
| GET | /shipments | Shipment[] |
| POST | /shipments {scenario} | Shipment |
| GET | /shipments/{id} | Shipment |
| GET | /shipments/{id}/readings?day=n | {day, safe_min, safe_max, readings:[{t,temp_c}]} |
| POST | /shipments/{id}/bill | Shipment (days classified, meter events sent) |
| GET | /shipments/{id}/invoice-preview | InvoiceView (status "preview") |
| POST | /shipments/{id}/finalize | InvoiceView (status "open", hosted_invoice_url) |
| POST | /shipments/{id}/days/{n}/dispute | DisputeResult |
| GET | /events | WebhookEvent[] |
| POST | /events/{id}/replay | {duplicate:true} |
| POST | /webhooks/stripe | 200 |

## Timeline (3.5 hours)
| Time | Backend worktree | Frontend worktree |
|---|---|---|
| 0:00-0:20 (M0) | Sandbox check script: meter, price, customer, send_invoice subscription, meter event, invoice preview, credit note. Note what's missing. | Layout, routing, mock data from contract |
| 0:20-1:15 (M1) | Readings generator (3 scenarios), classifier, POST/GET shipments, readings endpoint | Shipment list + "Simulate shipment" buttons, shipment detail with day cards |
| **1:15 SYNC 1** | Merge both into main. Frontend switches shipments list/detail to the real API. | |
| 1:15-2:15 (M2) | Bill endpoint with meter events, invoice preview, finalize | Temperature chart with safe band, invoice view with lines, status and evidence link |
| **2:15 SYNC 2** | Merge. Frontend uses real invoice endpoints. | |
| 2:15-3:00 (M3) | Dispute flow, credit note, webhooks, idempotency, events + replay | Dispute button and result panel, webhook feed with duplicate badge |
| **3:00 SYNC 3 + FEATURE FREEZE** | Final merge to main, both worktrees run from main | |
| 3:00-3:30 | Fix bugs only | Fix bugs only, rehearse twice, record a backup video |

## Known risks
- Meter events are processed asynchronously, so previews can lag. Test this in M0 and pre-run shipments before the demo.
- Webhook delivery needs the Stripe CLI: `stripe listen --forward-to localhost:8000/api/webhooks/stripe`. Run it only on the backend side.
- Memory state is lost on restart. Seed 3 shipments on startup.

## Cut list (cut from the top, never cut the last four)
1. Volume tiers  2. Fancy chart styling  3. `clean` scenario  4. Replay button UI
5. NEVER CUT: meter events, invoice preview, dispute + credit note, webhook idempotency.

## Demo script (3 minutes)
1. Pitch: exporter, importer, the trust problem (one number, one named customer type).
2. Simulate an `excursion` shipment. Chart shows the red band on day 3. Click Bill: only day 3 is discounted.
3. Show the invoice preview (4 days at 40.00, 1 at 10.00) and the evidence link. Finalize.
4. Simulate a `gap` shipment. Day 4 is provisional. Dispute day 4: logger backfill shows an excursion, the dispute is upheld, a 30.00 credit note appears on the invoice.
5. Show the Stripe dashboard side by side: meter events, invoice, credit note.
6. Replay a webhook: duplicate detected, nothing double-processed.
7. Pay the invoice with the 4242 test card, and the status flips to closed.

## Merge protocol
- Each agent commits small and often on its own branch. Nobody touches `main` except the human.
- At each SYNC, from the `Cold-Bill` folder: `git merge feat/backend`, `git merge feat/frontend`. Then, in each worktree: `git merge main`.
- Backend and frontend edit disjoint folders, so conflicts should not happen. If one does, stop and ask the human.
- If the contract is wrong, the agent stops and tells the human. The human edits `contract/API.md` on `main`, then merges main into both worktrees.