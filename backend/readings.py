"""Temperature readings generator and day classifier for ColdBill."""

import math
from datetime import datetime, timedelta, timezone
from typing import Optional

from models import DayState, Reading, ScenarioType

SAFE_MIN = 2.0
SAFE_MAX = 8.0
INTERVAL_MINUTES = 30
READINGS_PER_DAY = 48


def _base_temp(day: int, slot: int) -> float:
    """Generate a realistic cold-chain baseline temperature between 3.8 C and 5.6 C."""
    wave = math.sin((day * 13 + slot) * 0.35) * 0.8
    return round(4.7 + wave, 2)


def _day_timestamps(day_date: datetime) -> list[str]:
    return [
        (day_date + timedelta(minutes=slot * INTERVAL_MINUTES))
        .isoformat()
        .replace("+00:00", "Z")
        for slot in range(READINGS_PER_DAY)
    ]


def generate_backfill_day4(start_date: datetime) -> list[Reading]:
    """Generate the logger backfill for day 4 of a `gap` shipment (3-hour excursion)."""
    day_date = start_date + timedelta(days=3)
    timestamps = _day_timestamps(day_date)
    readings: list[Reading] = []
    # 3-hour excursion = 6 consecutive 30-minute readings (slots 20..25) around 11.4 C
    for slot, ts in enumerate(timestamps):
        if 20 <= slot <= 25:
            temp = round(11.2 + 0.3 * math.sin(slot), 2)
        else:
            temp = _base_temp(4, slot)
        readings.append(Reading(t=ts, temp_c=temp))
    return readings


def generate_shipment_readings(
    scenario: ScenarioType,
    start_date: Optional[datetime] = None,
) -> dict[int, list[Reading]]:
    """Generate 5 days of 30-minute temperature readings for a scenario."""
    if start_date is None:
        today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        start_date = today - timedelta(days=5)

    days_map: dict[int, list[Reading]] = {}
    for day in range(1, 6):
        if scenario == "gap" and day == 4:
            days_map[day] = []
            continue

        day_date = start_date + timedelta(days=day - 1)
        timestamps = _day_timestamps(day_date)
        readings: list[Reading] = []
        for slot, ts in enumerate(timestamps):
            if scenario == "excursion" and day == 3 and 18 <= slot <= 25:
                # 4-hour spike = 8 consecutive 30-min readings around 12 C (door left open)
                temp = round(11.8 + 0.4 * math.sin(slot), 2)
            else:
                temp = _base_temp(day, slot)
            readings.append(Reading(t=ts, temp_c=temp))
        days_map[day] = readings

    return days_map


def classify_day(readings: list[Reading]) -> tuple[DayState, Optional[int], int]:
    """Classify a day's readings according to ColdBill rules.

    - 0 readings -> ("provisional", None, 0)
    - <= 2 out-of-range readings (<= 60 min) -> ("in_range", count*30, len)
    - > 2 out-of-range readings -> ("out_of_range", count*30, len)
    """
    count = len(readings)
    if count == 0:
        return ("provisional", None, 0)

    out_count = sum(1 for r in readings if r.temp_c < SAFE_MIN or r.temp_c > SAFE_MAX)
    out_minutes = out_count * INTERVAL_MINUTES
    state: DayState = "in_range" if out_count <= 2 else "out_of_range"
    return (state, out_minutes, count)
