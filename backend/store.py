"""Persistent JSON-backed in-memory state store for ColdBill."""

import json
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from evidence import get_public_base_url
from models import CreditNote, Day, Reading, ScenarioType, Shipment, StripeInfo, WebhookEvent
from readings import classify_day, generate_shipment_readings

STATE_PATH = Path(__file__).resolve().parent / "data" / "state.json"

SCENARIO_NAMES: dict[ScenarioType, str] = {
    "clean": "Kochi Shrimp Export",
    "excursion": "Nashik Grape Airfreight",
    "gap": "Bengaluru Rose Cargo",
}


class MemoryStore:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.shipments: dict[str, Shipment] = {}
        self.readings: dict[str, dict[int, list[Reading]]] = {}
        self.original_readings: dict[str, dict[int, list[Reading]]] = {}
        self.start_dates: dict[str, datetime] = {}
        self.credit_notes: dict[str, list[CreditNote]] = {}
        self.events: list[WebhookEvent] = []
        self.raw_events: dict[str, dict] = {}
        self.processed_event_ids: set[str] = set()
        self.boot_id: str = uuid.uuid4().hex[:4]
        self._seq: int = 0

    def next_id(self) -> str:
        self._seq += 1
        return f"shp_{self.boot_id}_{self._seq:03d}"

    def save(self) -> None:
        with self._lock:
            STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "boot_id": self.boot_id,
                "seq": self._seq,
                "shipments": {k: v.model_dump() for k, v in self.shipments.items()},
                "readings": {
                    shp_id: {
                        str(day): [r.model_dump() for r in rlist]
                        for day, rlist in days_map.items()
                    }
                    for shp_id, days_map in self.readings.items()
                },
                "original_readings": {
                    shp_id: {
                        str(day): [r.model_dump() for r in rlist]
                        for day, rlist in days_map.items()
                    }
                    for shp_id, days_map in self.original_readings.items()
                },
                "start_dates": {k: v.isoformat() for k, v in self.start_dates.items()},
                "credit_notes": {
                    k: [cn.model_dump() for cn in cns]
                    for k, cns in self.credit_notes.items()
                },
                "events": [e.model_dump() for e in self.events],
                "raw_events": self.raw_events,
                "processed_event_ids": sorted(self.processed_event_ids),
            }
            tmp_path = STATE_PATH.with_suffix(".tmp")
            tmp_path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
            tmp_path.replace(STATE_PATH)

    def load(self) -> bool:
        if not STATE_PATH.exists():
            return False
        with self._lock:
            data = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            self.boot_id = data.get("boot_id", self.boot_id)
            self._seq = int(data.get("seq", 0))
            self.shipments = {
                k: Shipment.model_validate(v) for k, v in data.get("shipments", {}).items()
            }
            self.readings = {
                shp_id: {
                    int(day): [Reading.model_validate(r) for r in rlist]
                    for day, rlist in days_map.items()
                }
                for shp_id, days_map in data.get("readings", {}).items()
            }
            self.original_readings = {
                shp_id: {
                    int(day): [Reading.model_validate(r) for r in rlist]
                    for day, rlist in days_map.items()
                }
                for shp_id, days_map in data.get("original_readings", {}).items()
            }
            base_url = get_public_base_url()
            for shp_id, shp in self.shipments.items():
                for day_obj in shp.days:
                    day_obj.evidence_url = f"{base_url}/evidence/{shp_id}/{day_obj.day}"
            self.start_dates = {
                k: datetime.fromisoformat(v) for k, v in data.get("start_dates", {}).items()
            }
            self.credit_notes = {
                k: [CreditNote.model_validate(cn) for cn in cns]
                for k, cns in data.get("credit_notes", {}).items()
            }
            self.events = [WebhookEvent.model_validate(e) for e in data.get("events", [])]
            self.raw_events = data.get("raw_events", {})
            self.processed_event_ids = set(data.get("processed_event_ids", []))
            return True

    def create_shipment(self, scenario: ScenarioType, name: Optional[str] = None) -> Shipment:
        with self._lock:
            shp_id = self.next_id()
            start_date = datetime.now(timezone.utc).replace(
                hour=0, minute=0, second=0, microsecond=0
            ) - timedelta(days=5)

            days_readings = generate_shipment_readings(scenario, start_date=start_date)
            days: list[Day] = []
            for day_num in range(1, 6):
                day_date = (start_date + timedelta(days=day_num - 1)).strftime("%Y-%m-%d")
                state, out_minutes, count = classify_day(days_readings[day_num])
                days.append(
                    Day(
                        day=day_num,
                        date=day_date,
                        state=state,
                        out_of_range_minutes=out_minutes,
                        readings_count=count,
                        billed_as=None,
                        disputed=False,
                        evidence_url=f"{get_public_base_url()}/evidence/{shp_id}/{day_num}",
                    )
                )

            label = name or f"{SCENARIO_NAMES[scenario]} #{self._seq:03d}"
            shipment = Shipment(
                id=shp_id,
                name=label,
                scenario=scenario,
                status="created",
                days=days,
                stripe=StripeInfo(),
            )
            self.shipments[shp_id] = shipment
            self.readings[shp_id] = days_readings
            self.original_readings[shp_id] = {}
            self.start_dates[shp_id] = start_date
            self.credit_notes[shp_id] = []
            self.save()
            return shipment

    def seed(self) -> None:
        with self._lock:
            if self.shipments:
                return
            self.create_shipment("clean", "Kochi Shrimp Export #001")
            self.create_shipment("excursion", "Nashik Grape Airfreight #002")
            self.create_shipment("gap", "Bengaluru Rose Cargo #003")


store = MemoryStore()
if not store.load():
    store.seed()
