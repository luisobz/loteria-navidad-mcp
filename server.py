from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

from engine import load_snapshot, validate_batch, validate_number

READ_ONLY_ANNOTATIONS = ToolAnnotations(
    readOnlyHint=True,
    destructiveHint=False,
    idempotentHint=True,
    openWorldHint=False,
)

mcp = FastMCP(
    "agentrepo-loteria",
    instructions=(
        "Consulta de solo lectura para la Lotería de Navidad 2026 de España. "
        "Conserva siempre los ceros iniciales en números de 5 cifras. "
        "Si el estado es pending o source_unavailable, nunca anuncies 0 €; "
        "reserva 'Sin premio' solo para no_prize con final=true. "
        "Indica siempre si el resultado es provisional o definitivo, la fuente, "
        "la hora y el donativo o recargo si existe."
    ),
)


@mcp.tool(annotations=READ_ONLY_ANNOTATIONS)
def validar_numero(
    numero: str,
    importe_jugado: str = "20",
    importe_pagado: str | None = None,
) -> dict[str, Any]:
    """Comprueba un número de 5 cifras de la Lotería de Navidad 2026 con importe jugado y pagado."""
    snapshot = load_snapshot()
    return validate_number(
        number=numero,
        played=importe_jugado,
        paid=importe_pagado,
        snapshot=snapshot,
    )


@mcp.tool(annotations=READ_ONLY_ANNOTATIONS)
def validar_numeros(participaciones: list[dict[str, Any]]) -> dict[str, Any]:
    """Comprueba entre 1 y 100 décimos o participaciones de la Lotería de Navidad 2026 en un lote."""
    snapshot = load_snapshot()
    return validate_batch(entries=participaciones, snapshot=snapshot)


if __name__ == "__main__":
    mcp.run()
