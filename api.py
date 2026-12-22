from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from engine import LotteryValidationError, load_snapshot, validate_batch

app = FastAPI(
    title="AgentRepo Lotería de Navidad 2026 API",
    version="1.0.0",
    description=(
        "API pública de solo lectura para comprobar décimos y participaciones "
        "de la Lotería de Navidad 2026 de España, separando donativos y retención fiscal."
    ),
)


class TicketInput(BaseModel):
    number: str = Field(..., pattern=r"^[0-9]{5}$", description="Número de 5 cifras con ceros iniciales.")
    played: str = Field(default="20", description="Importe jugado en euros.")
    paid: str | None = Field(default=None, description="Importe pagado en euros (opcional).")


class ValidateRequest(BaseModel):
    items: list[TicketInput] = Field(..., min_length=1, max_length=100)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/loteria/results")
def get_results() -> dict[str, Any]:
    snapshot = load_snapshot()
    if snapshot is None:
        return {
            "year": 2026,
            "verified": False,
            "complete": False,
            "source": None,
            "updated_at": None,
            "prizes": [],
        }
    return snapshot


@app.post("/api/loteria/validate")
def post_validate(payload: ValidateRequest) -> dict[str, Any]:
    snapshot = load_snapshot()
    try:
        entries = [item.model_dump() for item in payload.items]
        return validate_batch(entries=entries, snapshot=snapshot)
    except LotteryValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
