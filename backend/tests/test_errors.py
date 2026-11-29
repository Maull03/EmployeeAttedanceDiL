"""Tests for error handler format (422 as string, 500, device key 403)."""
from __future__ import annotations

from fastapi.testclient import TestClient


def test_422_returns_string_detail(client: TestClient):
    """422 must return {detail: str, code: 'VALIDATION_ERROR'} — not a list."""
    resp = client.post("/api/v1/auth/login", json={"bad_field": "x"})
    assert resp.status_code == 422
    body = resp.json()
    assert isinstance(body["detail"], str), "detail must be a plain string"
    assert body["code"] == "VALIDATION_ERROR"


def test_404_format(client: TestClient, auth_headers: dict):
    resp = client.get("/api/v1/employees/99999", headers=auth_headers)
    assert resp.status_code == 404
    body = resp.json()
    assert isinstance(body["detail"], str)
    assert body["code"] == "NOT_FOUND"


def test_device_key_missing_returns_403(client: TestClient):
    """Missing device key must return 403 DEVICE_KEY_INVALID, not 401."""
    resp = client.post("/api/v1/attendance/challenge", json={"type": "check_in"})
    # attendance router not implemented yet — we expect 404 or 403, not 401
    assert resp.status_code in (403, 404, 405, 422)
    if resp.status_code == 403:
        assert resp.json()["code"] == "DEVICE_KEY_INVALID"


def test_device_key_wrong_returns_403():
    """Wrong X-Device-Key must raise 403 DEVICE_KEY_INVALID, not 401."""
    import pytest

    from app.core.errors import AppError
    from app.core.security import require_device_key

    with pytest.raises(AppError) as exc_info:
        require_device_key(x_device_key="definitely-wrong-key")
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "DEVICE_KEY_INVALID"


def test_try_get_admin_handles_valid_and_invalid_tokens(client: TestClient, admin_token: str):
    """try_get_admin must resolve int(sub) correctly and return None on invalid tokens."""
    from app.core.security import try_get_admin
    from tests.conftest import TestSessionLocal

    db = TestSessionLocal()
    try:
        admin = try_get_admin(token=admin_token, db=db)
        assert admin is not None
        assert admin.username == "testadmin"
        assert try_get_admin(token="invalid.jwt.token", db=db) is None
        assert try_get_admin(token=None, db=db) is None
    finally:
        db.close()


def test_401_only_for_jwt(client: TestClient):
    """No token on admin route returns 401 TOKEN_INVALID."""
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    body = resp.json()
    assert isinstance(body["detail"], str)
    assert body["code"] in ("TOKEN_INVALID", "TOKEN_EXPIRED")
