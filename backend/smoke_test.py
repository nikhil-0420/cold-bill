"""End-to-end smoke test for the ColdBill backend (stdlib only).

Usage:
    python smoke_test.py [--base http://localhost:8000]
"""

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Optional


def http_req(
    method: str,
    url: str,
    body: Optional[dict[str, Any]] = None,
    timeout: int = 90,
) -> tuple[int, str]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8")


def http_json(
    method: str,
    url: str,
    body: Optional[dict[str, Any]] = None,
    timeout: int = 90,
) -> tuple[int, Any]:
    status, text = http_req(method, url, body=body, timeout=timeout)
    try:
        return status, json.loads(text)
    except json.JSONDecodeError:
        return status, {"raw": text}


def run_smoke(base: str) -> int:
    base = base.rstrip("/")
    t_start = time.monotonic()
    passed = 0
    failed = 0
    skipped = 0

    def record(status: str, name: str, reason: str) -> None:
        nonlocal passed, failed, skipped
        print(f"{status} | {name} | {reason}")
        if status == "PASS":
            passed += 1
        elif status == "FAIL":
            failed += 1
        else:
            skipped += 1

    # 1. Health check
    try:
        st, body = http_json("GET", f"{base}/api/health", timeout=10)
        if st == 200 and body == {"ok": True}:
            record("PASS", "health", "GET /api/health returned {ok: true}")
        else:
            record("FAIL", "health", f"expected 200 {{ok: true}}, got {st} {body}")
    except Exception as exc:
        record("FAIL", "health", f"request failed: {exc}")

    # 2. Seeded demo shipments exist
    try:
        st, shps = http_json("GET", f"{base}/api/shipments", timeout=15)
        scenarios = {s.get("scenario") for s in shps} if isinstance(shps, list) else set()
        if st == 200 and {"clean", "excursion", "gap"}.issubset(scenarios):
            record("PASS", "seeded_shipments", f"found seeded scenarios {sorted(scenarios)}")
        else:
            record("FAIL", "seeded_shipments", f"expected clean/excursion/gap, got {st} {scenarios}")
    except Exception as exc:
        record("FAIL", "seeded_shipments", f"request failed: {exc}")

    # 3-5. Excursion flow: dispute gating (created & billed), bill, preview (poll <=120s), finalize
    exc_id: Optional[str] = None
    try:
        st, exc_shp = http_json("POST", f"{base}/api/shipments", {"scenario": "excursion"}, timeout=15)
        if st != 200 or "id" not in exc_shp:
            record("FAIL", "create_excursion", f"got {st} {exc_shp}")
        else:
            exc_id = exc_shp["id"]

            # Dispute before billing -> 409 "Bill the shipment first"
            st_d0, b_d0 = http_json("POST", f"{base}/api/shipments/{exc_id}/days/3/dispute", timeout=15)
            if st_d0 == 409 and b_d0 == {"error": "Bill the shipment first"}:
                record("PASS", "dispute_before_bill", "returned 409 'Bill the shipment first'")
            else:
                record("FAIL", "dispute_before_bill", f"expected 409, got {st_d0} {b_d0}")

            # Bill excursion
            st_b, b_shp = http_json("POST", f"{base}/api/shipments/{exc_id}/bill", timeout=30)
            if st_b != 200 or b_shp.get("status") != "billed":
                record("FAIL", "bill_excursion", f"got {st_b} {b_shp}")
            else:
                # Dispute after billing but before finalize -> 409 "Finalize the invoice first, then dispute a charge"
                st_d1, b_d1 = http_json("POST", f"{base}/api/shipments/{exc_id}/days/3/dispute", timeout=15)
                if st_d1 == 409 and b_d1 == {"error": "Finalize the invoice first, then dispute a charge"}:
                    record("PASS", "dispute_before_finalize", "returned 409 'Finalize the invoice first, then dispute a charge'")
                else:
                    record("FAIL", "dispute_before_finalize", f"expected 409, got {st_d1} {b_d1}")

                # Poll invoice-preview up to 120s for 17000 cents (4x4000 + 1x1000)
                preview_ok = False
                last_prev = None
                deadline = time.monotonic() + 120.0
                while time.monotonic() < deadline:
                    st_p, prev = http_json("GET", f"{base}/api/shipments/{exc_id}/invoice-preview", timeout=30)
                    last_prev = (st_p, prev)
                    if st_p == 200 and prev.get("total_cents") == 17000:
                        lines = prev.get("lines", [])
                        has_4 = any(l.get("quantity") == 4 and l.get("unit_amount_cents") == 4000 for l in lines)
                        has_1 = any(l.get("quantity") == 1 and l.get("unit_amount_cents") == 1000 for l in lines)
                        if has_4 and has_1:
                            preview_ok = True
                            break
                    time.sleep(2)
                if preview_ok:
                    record("PASS", "excursion_preview", "total_cents=17000 (4x4000 + 1x1000)")
                else:
                    record("FAIL", "excursion_preview", f"timed out waiting for 17000 preview; last={last_prev}")

                # Finalize
                st_f, fin = http_json("POST", f"{base}/api/shipments/{exc_id}/finalize", timeout=90)
                if st_f == 200 and fin.get("status") == "open" and fin.get("hosted_invoice_url"):
                    record("PASS", "finalize_excursion", f"status=open hosted_invoice_url={fin['hosted_invoice_url'][:45]}...")
                else:
                    record("FAIL", "finalize_excursion", f"got {st_f} {fin}")
    except Exception as exc:
        record("FAIL", "excursion_flow", f"unexpected error: {exc}")

    # 6-9. Gap flow: create, bill, finalize, dispute day 4 (upheld), repeat day 4 (409), dispute day 1 (rejected), evidence checks
    gap_id: Optional[str] = None
    try:
        st, gap_shp = http_json("POST", f"{base}/api/shipments", {"scenario": "gap"}, timeout=15)
        if st != 200 or "id" not in gap_shp:
            record("FAIL", "create_gap", f"got {st} {gap_shp}")
        else:
            gap_id = gap_shp["id"]
            st_b, _ = http_json("POST", f"{base}/api/shipments/{gap_id}/bill", timeout=30)
            st_f, _ = http_json("POST", f"{base}/api/shipments/{gap_id}/finalize", timeout=90)
            if st_b != 200 or st_f != 200:
                record("FAIL", "gap_bill_finalize", f"bill={st_b} finalize={st_f}")
            else:
                # Dispute day 4 -> upheld, 3000 credit note, amount_due 17000
                st_d4, d4 = http_json("POST", f"{base}/api/shipments/{gap_id}/days/4/dispute", timeout=30)
                st_inv, inv = http_json("GET", f"{base}/api/shipments/{gap_id}/invoice-preview", timeout=30)
                cn = d4.get("credit_note") if isinstance(d4, dict) else None
                if (
                    st_d4 == 200
                    and d4.get("outcome") == "upheld"
                    and cn
                    and cn.get("amount_cents") == 3000
                    and st_inv == 200
                    and inv.get("amount_due_cents") == 17000
                ):
                    record("PASS", "gap_dispute_day4", f"upheld cn={cn['id']} (3000c) amount_due=17000")
                else:
                    record("FAIL", "gap_dispute_day4", f"d4={st_d4} {d4} inv={st_inv} {inv}")

                # Repeat dispute day 4 -> 409 "Day already disputed"
                st_dup, b_dup = http_json("POST", f"{base}/api/shipments/{gap_id}/days/4/dispute", timeout=15)
                if st_dup == 409 and b_dup == {"error": "Day already disputed"}:
                    record("PASS", "duplicate_dispute", "returned 409 'Day already disputed'")
                else:
                    record("FAIL", "duplicate_dispute", f"expected 409, got {st_dup} {b_dup}")

                # Dispute day 1 -> rejected, no credit note
                st_d1, d1 = http_json("POST", f"{base}/api/shipments/{gap_id}/days/1/dispute", timeout=15)
                if st_d1 == 200 and d1.get("outcome") == "rejected" and d1.get("credit_note") is None:
                    record("PASS", "gap_dispute_day1", "rejected with no credit note")
                else:
                    record("FAIL", "gap_dispute_day1", f"expected rejected, got {st_d1} {d1}")

                # Evidence pages for shipment and day 4 (200, 64-char hex hash, stable across 2 requests)
                st_es1, html_s1 = http_req("GET", f"{base}/evidence/{gap_id}", timeout=15)
                st_es2, html_s2 = http_req("GET", f"{base}/evidence/{gap_id}", timeout=15)
                m_s1 = re.search(r"Shipment SHA-256:</strong>\s*([0-9a-f]{64})", html_s1)
                m_s2 = re.search(r"Shipment SHA-256:</strong>\s*([0-9a-f]{64})", html_s2)

                st_ed1, html_d1 = http_req("GET", f"{base}/evidence/{gap_id}/4", timeout=15)
                st_ed2, html_d2 = http_req("GET", f"{base}/evidence/{gap_id}/4", timeout=15)
                m_d1 = re.search(r"<strong>SHA-256:</strong>\s*([0-9a-f]{64})", html_d1)
                m_d2 = re.search(r"<strong>SHA-256:</strong>\s*([0-9a-f]{64})", html_d2)

                if (
                    st_es1 == 200 and st_es2 == 200 and m_s1 and m_s2 and m_s1.group(1) == m_s2.group(1)
                    and st_ed1 == 200 and st_ed2 == 200 and m_d1 and m_d2 and m_d1.group(1) == m_d2.group(1)
                ):
                    record("PASS", "evidence_pages", f"200 OK with stable 64-char SHA-256 ({m_d1.group(1)[:12]}...)")
                else:
                    record("FAIL", "evidence_pages", f"statuses=({st_es1},{st_ed1}) hash_match={bool(m_s1 and m_d1)}")
    except Exception as exc:
        record("FAIL", "gap_flow", f"unexpected error: {exc}")

    # 10. Unknown shipment id -> 404 {error} on /api and 404 HTML on /evidence
    try:
        st_api, b_api = http_json("GET", f"{base}/api/shipments/unknown_smoke_999", timeout=10)
        st_ev, h_ev = http_req("GET", f"{base}/evidence/unknown_smoke_999", timeout=10)
        if st_api == 404 and isinstance(b_api, dict) and "error" in b_api and st_ev == 404 and "404" in h_ev:
            record("PASS", "unknown_404", "404 {error} on /api and 404 HTML page on /evidence")
        else:
            record("FAIL", "unknown_404", f"api=({st_api},{b_api}) ev={st_ev}")
    except Exception as exc:
        record("FAIL", "unknown_404", f"request failed: {exc}")

    # 11. Events list + replay if an event exists
    try:
        st_evts, evts = http_json("GET", f"{base}/api/events", timeout=10)
        if st_evts != 200 or not isinstance(evts, list):
            record("FAIL", "events_list", f"expected 200 list, got {st_evts} {evts}")
        elif len(evts) == 0:
            record("SKIP", "events_replay", "no webhook events recorded yet (stripe listen not forwarding)")
        else:
            evt_id = evts[0]["id"]
            st_rep, rep = http_json("POST", f"{base}/api/events/{evt_id}/replay", timeout=10)
            if st_rep == 200 and rep == {"duplicate": True}:
                record("PASS", "events_replay", f"replayed {evt_id} -> duplicate=true")
            else:
                record("FAIL", "events_replay", f"expected 200 {{duplicate: true}}, got {st_rep} {rep}")
    except Exception as exc:
        record("FAIL", "events_replay", f"request failed: {exc}")

    elapsed = round(time.monotonic() - t_start, 2)
    print(f"\nSUMMARY: passed={passed} failed={failed} skipped={skipped} total_time={elapsed}s")
    return 1 if failed > 0 else 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Run ColdBill backend smoke test.")
    parser.add_argument("--base", default="http://localhost:8000", help="Backend base URL")
    args = parser.parse_args()
    sys.exit(run_smoke(args.base))


if __name__ == "__main__":
    main()
