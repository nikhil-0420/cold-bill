"""In-memory state store for ColdBill."""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from models import CreditNote, Day, Reading, ScenarioType, Shipment, StripeInfo, WebhookEvent
from readings import classify_day, generate_shipment_readings

SCENARIO_NAMES: dict[ScenarioType, str] = {
    "clean": "Kochi Shrimp Export",
    "excursion": "Nashik Grape Airfreight",
    "gap": "Bengaluru Rose Cargo",
}


class MemoryStore:
    def __init__(self) -> None:
        self.shipments: dict[str, Shipment] = {}
        self.readings: dict[str, dict[int, list[Reading]]] = {}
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

    def create_shipment(self, scenario: ScenarioType, name: Optional[str] = None) -> Shipment:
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
                    evidence_url=f"http://localhost:8000/api/shipments/{shp_id}/readings?day={day_num}",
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
        self.start_dates[shp_id] = start_date
        self.credit_notes[shp_id] = []
        return shipment

    def seed(self) -> None:
        if self.shipments:
            return
        self.create_shipment("clean", "Kochi Shrimp Export #001")
        self.create_shipment("excursion", "Nashik Grape Airfreight #002")
        self.create_shipment("gap", "Bengaluru Rose Cargo #003")


store = MemoryStore()
store.seed()
