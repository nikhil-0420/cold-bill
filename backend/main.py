"""ColdBill FastAPI backend."""

import os
from pathlib import Path

import stripe
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from models import CreateShipmentRequest, ReadingsResponse, Shipment
from readings import SAFE_MAX, SAFE_MIN
from store import store

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(dotenv_path=ENV_PATH)

stripe_key = os.getenv("STRIPE_SECRET_KEY", "")
if stripe_key and stripe_key.startswith("sk_test_"):
    stripe.api_key = stripe_key


class ApiError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        self.status_code = status_code
        self.message = message


app = FastAPI(title="ColdBill API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ApiError)
async def api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message})


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"error": str(exc.detail)})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"error": str(exc.errors())})


api = APIRouter(prefix="/api")


@api.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@api.get("/shipments", response_model=list[Shipment])
def list_shipments() -> list[Shipment]:
    return list(store.shipments.values())


@api.post("/shipments", response_model=Shipment)
def create_shipment(body: CreateShipmentRequest) -> Shipment:
    return store.create_shipment(body.scenario)


@api.get("/shipments/{shipment_id}", response_model=Shipment)
def get_shipment(shipment_id: str) -> Shipment:
    shipment = store.shipments.get(shipment_id)
    if not shipment:
        raise ApiError(404, f"Unknown shipment: {shipment_id}")
    return shipment


@api.get("/shipments/{shipment_id}/readings", response_model=ReadingsResponse)
def get_shipment_readings(
    shipment_id: str,
    day: int = Query(..., ge=1, le=5),
) -> ReadingsResponse:
    if shipment_id not in store.shipments:
        raise ApiError(404, f"Unknown shipment: {shipment_id}")
    day_readings = store.readings[shipment_id].get(day, [])
    return ReadingsResponse(
        day=day,
        safe_min=SAFE_MIN,
        safe_max=SAFE_MAX,
        readings=day_readings,
    )


app.include_router(api)
