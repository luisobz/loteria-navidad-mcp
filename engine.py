from __future__ import annotations

import os
import re
import time
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

import httpx

DEFAULT_RESULTS_URL = "https://media.agentrepo.dev/loteria/2026-results.json"
CACHE_TTL_SECONDS = 60.0

PRIZE_PER_DECIMO: dict[str, Decimal] = {
    "first": Decimal("400000"),
    "second": Decimal("125000"),
    "third": Decimal("50000"),
    "fourth": Decimal("20000"),
    "fifth": Decimal("6000"),
    "pedrea": Decimal("100"),
}

EXPECTED_COUNTS: dict[str, int] = {
    "first": 1,
    "second": 1,
    "third": 1,
    "fourth": 2,
    "fifth": 8,
    "pedrea": 1794,
}

APPROX_PER_DECIMO: dict[str, Decimal] = {
    "first": Decimal("2000"),
    "second": Decimal("1250"),
    "third": Decimal("960"),
}

EXEMPT_PER_DECIMO = Decimal("40000")
DECIMO_PRICE = Decimal("20")
TAX_RATE = Decimal("0.20")
CENT = Decimal("0.01")

FIVE_DIGITS_RE = re.compile(r"^[0-9]{5}$")
MONEY_RE = re.compile(r"^[0-9]+(?:\.[0-9]{1,2})?$")

_cache: dict[str, Any] = {"data": None, "expires_at": 0.0, "url": None}


class LotteryValidationError(ValueError):
    """Raised when a ticket number or amount fails validation."""


def _q(amount: Decimal) -> str:
    return f"{amount.quantize(CENT, rounding=ROUND_HALF_UP):.2f}"


def parse_euro_amount(raw: str | int | float | Decimal) -> Decimal:
    text = str(raw).strip().replace(",", ".")
    if not MONEY_RE.match(text):
        raise LotteryValidationError("Importes inválidos")
    try:
        value = Decimal(text)
    except InvalidOperation as exc:
        raise LotteryValidationError("Importes inválidos") from exc
    if value <= 0:
        raise LotteryValidationError("Importes inválidos")
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _proportional(per_decimo: Decimal, played: Decimal) -> Decimal:
    return (per_decimo * played / DECIMO_PRICE).quantize(CENT, rounding=ROUND_HALF_UP)


def _proportional_tax(per_decimo: Decimal, played: Decimal) -> Decimal:
    taxable_per_decimo = max(Decimal("0"), per_decimo - EXEMPT_PER_DECIMO)
    if taxable_per_decimo == 0:
        return Decimal("0.00")
    return (taxable_per_decimo * TAX_RATE * played / DECIMO_PRICE).quantize(
        CENT, rounding=ROUND_HALF_UP
    )


def _validate_snapshot(snapshot: Any) -> tuple[list[dict[str, str]], bool, bool, str | None, str | None]:
    if not isinstance(snapshot, dict):
        raise ValueError("Snapshot missing")
    if snapshot.get("year") != 2026 or not isinstance(snapshot.get("prizes"), list):
        raise ValueError("Invalid snapshot year or prizes")

    seen: set[str] = set()
    counts = {k: 0 for k in EXPECTED_COUNTS}
    rows: list[dict[str, str]] = []

    for item in snapshot["prizes"]:
        if not isinstance(item, dict):
            raise ValueError("Invalid prize row")
        num = item.get("number")
        kind = item.get("kind")
        if (
            not isinstance(num, str)
            or not FIVE_DIGITS_RE.match(num)
            or num in seen
            or not isinstance(kind, str)
            or kind not in PRIZE_PER_DECIMO
        ):
            raise ValueError("Invalid prize entry")
        seen.add(num)
        counts[kind] += 1
        if counts[kind] > EXPECTED_COUNTS[kind]:
            raise ValueError("Too many prizes for category")
        rows.append({"number": num, "kind": kind})

    source = snapshot.get("source") if isinstance(snapshot.get("source"), str) and snapshot.get("source") else None
    updated_at = snapshot.get("updated_at") if isinstance(snapshot.get("updated_at"), str) and snapshot.get("updated_at") else None
    verified = snapshot.get("verified") is True and bool(source) and bool(updated_at)
    all_counts_match = (
        counts["first"] == EXPECTED_COUNTS["first"]
        and counts["second"] == EXPECTED_COUNTS["second"]
        and counts["third"] == EXPECTED_COUNTS["third"]
        and counts["fourth"] == EXPECTED_COUNTS["fourth"]
        and counts["fifth"] == EXPECTED_COUNTS["fifth"]
        and 1790 <= counts["pedrea"] <= EXPECTED_COUNTS["pedrea"]
    )
    complete = verified and snapshot.get("complete") is True and all_counts_match
    return rows, verified, complete, source, updated_at


def validate_number(
    number: str,
    played: str | int | float | Decimal = "20",
    paid: str | int | float | Decimal | None = None,
    snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    num = number.strip() if isinstance(number, str) else ""
    if not FIVE_DIGITS_RE.match(num):
        raise LotteryValidationError("Número: cinco cifras como texto")

    played_dec = parse_euro_amount(played)
    paid_dec = played_dec if paid is None or str(paid).strip() == "" else parse_euro_amount(paid)
    if paid_dec < played_dec:
        raise LotteryValidationError("El importe pagado no puede ser inferior al jugado")

    donation = paid_dec - played_dec

    try:
        rows, verified, complete, source, updated_at = _validate_snapshot(snapshot)
    except ValueError:
        return {
            "number": num,
            "status": "source_unavailable",
            "final": False,
            "played": _q(played_dec),
            "paid": _q(paid_dec),
            "donationOrFee": _q(donation),
            "prizes": [],
            "gross": None,
            "estimatedTax": None,
            "net": None,
            "source": None,
            "updatedAt": None,
        }

    if not verified:
        return {
            "number": num,
            "status": "pending",
            "final": False,
            "played": _q(played_dec),
            "paid": _q(paid_dec),
            "donationOrFee": _q(donation),
            "prizes": [],
            "gross": None,
            "estimatedTax": None,
            "net": None,
            "source": source,
            "updatedAt": updated_at,
        }

    hits: list[dict[str, Any]] = []
    total_gross = Decimal("0.00")
    total_tax = Decimal("0.00")
    x = int(num)

    def add_hit(kind: str, per_decimo: Decimal) -> None:
        nonlocal total_gross, total_tax
        gross = _proportional(per_decimo, played_dec)
        tax = _proportional_tax(per_decimo, played_dec)
        total_gross += gross
        total_tax += tax
        hits.append({"kind": kind, "perDecimo": int(per_decimo), "gross": _q(gross)})

    for row in rows:
        r_num = row["number"]
        r_kind = row["kind"]
        v = int(r_num)

        if num == r_num:
            add_hit(r_kind, PRIZE_PER_DECIMO[r_kind])
        if r_kind in ("first", "second", "third"):
            prev_n = (v + 99_999) % 100_000
            next_n = (v + 1) % 100_000
            if x in (prev_n, next_n):
                add_hit(f"approx_{r_kind}", APPROX_PER_DECIMO[r_kind])
            if num != r_num and num[-2:] == r_num[-2:]:
                add_hit(f"ending_{r_kind}", Decimal("100"))
        if r_kind in ("first", "second", "third", "fourth") and num != r_num and num[:3] == r_num[:3]:
            add_hit(f"hundred_{r_kind}", Decimal("100"))
        if r_kind == "first" and num != r_num and num[-1:] == r_num[-1:]:
            add_hit("refund", Decimal("20"))

    has_money = bool(hits) or complete
    status = "prize_confirmed" if hits else ("no_prize" if complete else "pending")

    return {
        "number": num,
        "status": status,
        "final": complete,
        "played": _q(played_dec),
        "paid": _q(paid_dec),
        "donationOrFee": _q(donation),
        "prizes": hits,
        "gross": _q(total_gross) if has_money else None,
        "estimatedTax": _q(total_tax) if has_money else None,
        "net": _q(total_gross - total_tax) if has_money else None,
        "source": source,
        "updatedAt": updated_at,
    }


def validate_batch(
    entries: list[dict[str, Any]],
    snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not isinstance(entries, list) or not (1 <= len(entries) <= 100):
        raise LotteryValidationError("Entre 1 y 100 participaciones")

    results: list[dict[str, Any]] = []
    known_net = Decimal("0.00")

    for entry in entries:
        if not isinstance(entry, dict):
            raise LotteryValidationError("Participación inválida")
        num = entry.get("number") if "number" in entry else entry.get("numero", "")
        played = entry.get("played") if "played" in entry else entry.get("importe_jugado", "20")
        paid = entry.get("paid") if "paid" in entry else entry.get("importe_pagado")
        res = validate_number(number=num, played=played, paid=paid, snapshot=snapshot)
        if res["net"] is not None:
            known_net += Decimal(res["net"])
        results.append(res)

    return {
        "results": results,
        "knownNet": _q(known_net),
        "final": all(r["final"] for r in results),
    }


def load_snapshot(url: str | None = None, force_refresh: bool = False) -> dict[str, Any] | None:
    target = (url or os.environ.get("RESULTS_URL") or DEFAULT_RESULTS_URL).strip()
    if not target.startswith("https://"):
        return None

    now = time.monotonic()
    if (
        not force_refresh
        and _cache["data"] is not None
        and _cache["url"] == target
        and _cache["expires_at"] > now
    ):
        return _cache["data"]

    try:
        with httpx.Client(timeout=5.0, headers={"Accept": "application/json", "User-Agent": "agentrepo-loteria-mcp/1.0"}) as client:
            resp = client.get(target)
            resp.raise_for_status()
            data = resp.json()
            _cache["data"] = data
            _cache["url"] = target
            _cache["expires_at"] = now + CACHE_TTL_SECONDS
            return data
    except Exception:
        return _cache["data"] if _cache["url"] == target else None
