from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import api
from engine import LotteryValidationError, validate_batch, validate_number

PROVISIONAL_SNAPSHOT = {
    "year": 2026,
    "verified": True,
    "complete": False,
    "source": "SELAE",
    "updated_at": "2026-12-22T11:00:00+01:00",
    "prizes": [
        {"number": "11076", "kind": "first"},
        {"number": "41078", "kind": "second"},
    ],
}


def test_preserves_leading_zeros_and_pending_never_returns_zero() -> None:
    res = validate_number("03842", played="2.40", paid="3", snapshot=PROVISIONAL_SNAPSHOT)
    assert res["number"] == "03842"
    assert res["status"] == "pending"
    assert res["final"] is False
    assert res["donationOrFee"] == "0.60"
    assert res["gross"] is None
    assert res["net"] is None


def test_first_prize_proportional_donation_and_tax() -> None:
    res = validate_number("11076", played="2.40", paid="3.00", snapshot=PROVISIONAL_SNAPSHOT)
    assert res["status"] == "prize_confirmed"
    assert res["donationOrFee"] == "0.60"
    assert res["gross"] == "48000.00"
    assert res["estimatedTax"] == "8640.00"
    assert res["net"] == "39360.00"


def test_approximation_and_refund_rules() -> None:
    approx = validate_number("11075", played="20", snapshot=PROVISIONAL_SNAPSHOT)
    assert approx["status"] == "prize_confirmed"
    assert any(h["kind"] == "approx_first" for h in approx["prizes"])

    refund = validate_number("99996", played="20", snapshot=PROVISIONAL_SNAPSHOT)
    assert refund["status"] == "prize_confirmed"
    assert any(h["kind"] == "refund" for h in refund["prizes"])
    assert refund["net"] == "20.00"


def test_source_unavailable_on_missing_snapshot() -> None:
    res = validate_number("00001", played="20", snapshot=None)
    assert res["status"] == "source_unavailable"
    assert res["net"] is None


def test_batch_validation_and_limits() -> None:
    batch = validate_batch(
        [
            {"number": "11076", "played": "2.40", "paid": "3.00"},
            {"number": "00001", "played": "20.00", "paid": "20.00"},
        ],
        snapshot=PROVISIONAL_SNAPSHOT,
    )
    assert batch["knownNet"] == "39360.00"
    assert batch["final"] is False
    assert len(batch["results"]) == 2

    with pytest.raises(LotteryValidationError):
        validate_batch([], snapshot=PROVISIONAL_SNAPSHOT)


def test_invalid_inputs_raise() -> None:
    with pytest.raises(LotteryValidationError):
        validate_number("123", snapshot=PROVISIONAL_SNAPSHOT)
    with pytest.raises(LotteryValidationError):
        validate_number("11076", played="20", paid="10", snapshot=PROVISIONAL_SNAPSHOT)


def test_fastapi_endpoints(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api, "load_snapshot", lambda: PROVISIONAL_SNAPSHOT)
    client = TestClient(api.app)

    assert client.get("/health").status_code == 200
    assert client.get("/api/loteria/results").json()["year"] == 2026

    resp = client.post(
        "/api/loteria/validate",
        json={
            "items": [
                {"number": "11076", "played": "2.40", "paid": "3.00"},
                {"number": "03842", "played": "20"},
            ]
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["knownNet"] == "39360.00"
    assert body["results"][0]["status"] == "prize_confirmed"
    assert body["results"][1]["status"] == "pending"
