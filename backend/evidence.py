"""Deterministic evidence hashing and self-contained HTML evidence pages for ColdBill."""

import hashlib
import html
import json
import os
from typing import Optional

from models import Day, Reading, Shipment
from readings import SAFE_MAX, SAFE_MIN


def get_public_base_url() -> str:
    return os.getenv("PUBLIC_BASE_URL", "http://localhost:8000").rstrip("/")


def canonical_readings_json(readings: list[Reading]) -> str:
    """Canonical JSON of readings (sorted keys, no whitespace) for deterministic SHA-256."""
    items = [{"t": r.t, "temp_c": r.temp_c} for r in readings]
    return json.dumps(items, sort_keys=True, separators=(",", ":"))


def hash_readings(readings: list[Reading]) -> str:
    """Return 64-char hex SHA-256 of canonical JSON of readings."""
    payload = canonical_readings_json(readings).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def hash_shipment(days_readings: dict[int, list[Reading]]) -> str:
    """Return SHA-256 over the five day hashes joined in order."""
    day_hashes = [hash_readings(days_readings.get(d, [])) for d in range(1, 6)]
    joined = "|".join(day_hashes).encode("utf-8")
    return hashlib.sha256(joined).hexdigest()


_BASE_CSS = """
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 32px 20px;
    background: #1a0b3d;
    color: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.55;
  }
  .wrap { max-width: 1040px; margin: 0 auto; }
  .card {
    background: #361968;
    border: 1px solid #896EDE;
    border-radius: 12px;
    padding: 24px;
    margin-bottom: 20px;
  }
  h1 { margin: 0 0 8px 0; font-size: 28px; color: #ffffff; }
  h2 { margin: 0 0 12px 0; font-size: 21px; color: #ffffff; }
  p { margin: 6px 0; }
  a { color: #c4b5fd; text-decoration: underline; }
  a:hover { color: #ffffff; }
  .meta-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 12px;
    margin-top: 14px;
  }
  .meta-item {
    background: rgba(26, 11, 61, 0.55);
    border: 1px solid rgba(137, 110, 222, 0.5);
    border-radius: 8px;
    padding: 12px 14px;
  }
  .label { font-size: 13px; color: #d8ccff; text-transform: uppercase; letter-spacing: 0.04em; }
  .value { font-size: 17px; font-weight: 600; margin-top: 4px; word-break: break-all; }
  .hash-box {
    background: #1a0b3d;
    border: 1px solid #896EDE;
    border-radius: 8px;
    padding: 12px 14px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 15px;
    word-break: break-all;
    margin-top: 10px;
  }
  .method { font-size: 14px; color: #d8ccff; margin-top: 6px; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 14px;
    font-size: 16px;
  }
  th, td {
    text-align: left;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(137, 110, 222, 0.35);
  }
  th { color: #d8ccff; font-weight: 600; }
  tr.in-range { background: rgba(52, 211, 153, 0.10); }
  tr.in-range td.temp { color: #6ee7b7; font-weight: 600; }
  tr.out-of-range { background: rgba(246, 71, 99, 0.24); }
  tr.out-of-range td.temp { color: #ff8fa3; font-weight: 700; }
  .badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 600;
  }
  .badge-in { background: rgba(52, 211, 153, 0.2); color: #6ee7b7; border: 1px solid #34d399; }
  .badge-out { background: rgba(246, 71, 99, 0.25); color: #ff9eb0; border: 1px solid #F64763; }
  .badge-prov { background: rgba(137, 110, 222, 0.28); color: #e2d9ff; border: 1px solid #896EDE; }
  .notice {
    background: rgba(137, 110, 222, 0.22);
    border-left: 4px solid #896EDE;
    padding: 12px 16px;
    border-radius: 6px;
    margin: 12px 0;
  }
"""


def _esc(val: object) -> str:
    return html.escape(str(val), quote=True)


def _state_badge(state: str) -> str:
    if state == "in_range":
        return '<span class="badge badge-in">in_range</span>'
    if state == "out_of_range":
        return '<span class="badge badge-out">out_of_range</span>'
    return f'<span class="badge badge-prov">{_esc(state)}</span>'


def render_404_page(title: str, message: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{_esc(title)} - ColdBill Evidence</title>
<style>{_BASE_CSS}</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>404 - {_esc(title)}</h1>
      <p>{_esc(message)}</p>
      <p style="margin-top:16px;"><a href="/api/shipments">View Shipments JSON</a></p>
    </div>
  </div>
</body>
</html>"""


def render_shipment_evidence_page(
    shipment: Shipment,
    days_readings: dict[int, list[Reading]],
) -> str:
    shipment_hash = hash_shipment(days_readings)
    rows_html = []
    for day in shipment.days:
        rlist = days_readings.get(day.day, [])
        d_hash = hash_readings(rlist)
        out_min = "N/A" if day.out_of_range_minutes is None else f"{day.out_of_range_minutes} min"
        billed_as = day.billed_as or "unbilled"
        rows_html.append(
            f"<tr>"
            f"<td><a href=\"/evidence/{_esc(shipment.id)}/{day.day}\">Day {day.day}</a></td>"
            f"<td>{_esc(day.date)}</td>"
            f"<td>{_state_badge(day.state)}</td>"
            f"<td>{_esc(billed_as)}</td>"
            f"<td>{_esc(out_min)}</td>"
            f"<td>{day.readings_count}</td>"
            f"<td style=\"font-family:monospace;font-size:14px;\">{_esc(d_hash[:16])}...</td>"
            f"</tr>"
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Evidence - {_esc(shipment.name)}</title>
<style>{_BASE_CSS}</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>ColdBill Logger Evidence</h1>
      <p>{_esc(shipment.name)} (<code>{_esc(shipment.id)}</code>)</p>
      <div class="meta-grid">
        <div class="meta-item"><div class="label">Scenario</div><div class="value">{_esc(shipment.scenario)}</div></div>
        <div class="meta-item"><div class="label">Status</div><div class="value">{_esc(shipment.status)}</div></div>
        <div class="meta-item"><div class="label">Safe Range</div><div class="value">{SAFE_MIN:.1f} to {SAFE_MAX:.1f} &deg;C</div></div>
      </div>
      <div class="hash-box"><strong>Shipment SHA-256:</strong> {_esc(shipment_hash)}</div>
      <div class="method">SHA-256 over the five day hashes joined in order (each day hash is SHA-256 of canonical JSON of readings).</div>
    </div>

    <div class="card">
      <h2>Shipment Days</h2>
      <table>
        <thead>
          <tr>
            <th>Day</th>
            <th>Date</th>
            <th>State</th>
            <th>Billed As</th>
            <th>Out of Range</th>
            <th>Readings</th>
            <th>Day Hash</th>
          </tr>
        </thead>
        <tbody>
          {"".join(rows_html)}
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>"""


def _render_readings_table(readings: list[Reading]) -> str:
    if not readings:
        return "<p>No logger readings recorded in this log.</p>"
    rows = []
    for r in readings:
        is_out = r.temp_c < SAFE_MIN or r.temp_c > SAFE_MAX
        cls = "out-of-range" if is_out else "in-range"
        status_txt = "OUT OF RANGE" if is_out else "IN RANGE"
        rows.append(
            f'<tr class="{cls}">'
            f"<td>{_esc(r.t)}</td>"
            f'<td class="temp">{r.temp_c:.2f} &deg;C</td>'
            f"<td>{_esc(status_txt)}</td>"
            f"</tr>"
        )
    return (
        "<table><thead><tr><th>Timestamp (UTC)</th><th>Temperature</th><th>Status</th></tr></thead>"
        f"<tbody>{''.join(rows)}</tbody></table>"
    )


def render_day_evidence_page(
    shipment: Shipment,
    day: Day,
    readings: list[Reading],
    original_readings: Optional[list[Reading]] = None,
) -> str:
    day_hash = hash_readings(readings)
    out_min = "N/A" if day.out_of_range_minutes is None else f"{day.out_of_range_minutes} min"
    billed_as = day.billed_as or "unbilled"

    backfill_section = ""
    if original_readings is not None:
        orig_hash = hash_readings(original_readings)
        backfill_section = f"""
    <div class="card">
      <div class="notice">
        The temperature logger synced late for this day, and the day was re-verified against the backfilled readings.
      </div>
      <h2>Original Log (at initial billing)</h2>
      <p>Readings count: {len(original_readings)}</p>
      <div class="hash-box"><strong>Original SHA-256:</strong> {_esc(orig_hash)}</div>
      <div class="method">SHA-256 of canonical JSON of readings</div>
      {_render_readings_table(original_readings)}
    </div>"""

    readings_title = "Backfilled Log (re-verified)" if original_readings is not None else "Logger Readings"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{_esc(shipment.id)} Day {day.day} - ColdBill Evidence</title>
<style>{_BASE_CSS}</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <p><a href="/evidence/{_esc(shipment.id)}">&larr; Back to Shipment {_esc(shipment.id)}</a></p>
      <h1>{_esc(shipment.name)} &mdash; Day {day.day}</h1>
      <p>Shipment ID: <code>{_esc(shipment.id)}</code> &middot; Date: <strong>{_esc(day.date)}</strong></p>
      <div class="meta-grid">
        <div class="meta-item"><div class="label">Safe Range</div><div class="value">{SAFE_MIN:.1f} to {SAFE_MAX:.1f} &deg;C</div></div>
        <div class="meta-item"><div class="label">State</div><div class="value">{_state_badge(day.state)}</div></div>
        <div class="meta-item"><div class="label">Billed As</div><div class="value">{_esc(billed_as)}</div></div>
        <div class="meta-item"><div class="label">Readings / Out of Range</div><div class="value">{day.readings_count} / {_esc(out_min)}</div></div>
      </div>
      <div class="hash-box"><strong>SHA-256:</strong> {_esc(day_hash)}</div>
      <div class="method">SHA-256 of canonical JSON of readings</div>
    </div>
    {backfill_section}
    <div class="card">
      <h2>{_esc(readings_title)}</h2>
      {_render_readings_table(readings)}
    </div>
  </div>
</body>
</html>"""
