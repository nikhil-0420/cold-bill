"""Pydantic models matching contract/API.md exactly."""

from typing import Literal, Optional
from pydantic import BaseModel

ScenarioType = Literal["clean", "excursion", "gap"]
ShipmentStatus = Literal["created", "billed", "invoiced", "closed"]
DayState = Literal["in_range", "out_of_range", "provisional"]
BilledAsType = Literal["in_range", "out_of_range"]


class StripeInfo(BaseModel):
    customer_id: Optional[str] = None
    subscription_id: Optional[str] = None
    invoice_id: Optional[str] = None
    hosted_invoice_url: Optional[str] = None


class Day(BaseModel):
    day: int
    date: str
    state: DayState
    out_of_range_minutes: Optional[int] = None
    readings_count: int
    billed_as: Optional[BilledAsType] = None
    disputed: bool = False
    evidence_url: str


class Shipment(BaseModel):
    id: str
    name: str
    scenario: ScenarioType
    status: ShipmentStatus
    days: list[Day]
    stripe: StripeInfo


class CreateShipmentRequest(BaseModel):
    scenario: ScenarioType


class Reading(BaseModel):
    t: str
    temp_c: float


class ReadingsResponse(BaseModel):
    day: int
    safe_min: float = 2.0
    safe_max: float = 8.0
    readings: list[Reading]


class InvoiceLine(BaseModel):
    description: str
    quantity: int
    unit_amount_cents: int
    amount_cents: int


class CreditNote(BaseModel):
    id: str
    amount_cents: int
    reason: str


class InvoiceView(BaseModel):
    status: Literal["preview", "open", "paid", "void"]
    lines: list[InvoiceLine]
    total_cents: int
    amount_due_cents: int
    credit_notes: list[CreditNote]
    hosted_invoice_url: Optional[str] = None
    evidence_url: str


class DisputeResult(BaseModel):
    outcome: Literal["upheld", "rejected"]
    reason: str
    day: int
    before: DayState
    after: DayState
    out_of_range_minutes: int
    credit_note: Optional[CreditNote] = None


class WebhookEvent(BaseModel):
    id: str
    type: str
    received_at: str
    summary: str
    duplicate: bool
