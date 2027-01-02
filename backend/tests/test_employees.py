"""Tests for employee CRUD endpoints."""
from __future__ import annotations

from fastapi.testclient import TestClient


def _create_emp(client, auth_headers, code="E001", name="Budi Santoso", position="Staff"):
    return client.post(
        "/api/v1/employees",
        json={"employee_code": code, "full_name": name, "position": position},
        headers=auth_headers,
    )


def test_create_employee(client: TestClient, auth_headers: dict):
    resp = _create_emp(client, auth_headers)
    assert resp.status_code == 201
    body = resp.json()
    assert body["employee_code"] == "E001"
    assert body["full_name"] == "Budi Santoso"
    assert body["position"] == "Staff"
    assert body["is_active"] is True
    assert body["face_registered"] is False
    assert body["face_samples"] == 0


def test_create_employee_no_position(client: TestClient, auth_headers: dict):
    resp = client.post(
        "/api/v1/employees",
        json={"employee_code": "E002", "full_name": "Sari"},
        headers=auth_headers,
    )
    assert resp.status_code == 201
    # position must always be string, never null
    assert isinstance(resp.json()["position"], str)
    assert resp.json()["position"] == ""


def test_create_duplicate_code(client: TestClient, auth_headers: dict):
    _create_emp(client, auth_headers, code="E003")
    resp = _create_emp(client, auth_headers, code="E003", name="Lain")
    assert resp.status_code == 409
    body = resp.json()
    assert isinstance(body["detail"], str)
    assert body["code"] == "EMPLOYEE_CODE_EXISTS"


def test_list_employees(client: TestClient, auth_headers: dict):
    _create_emp(client, auth_headers, code="E010", name="Andi")
    _create_emp(client, auth_headers, code="E011", name="Bowo")
    resp = client.get("/api/v1/employees", headers=auth_headers)
    assert resp.status_code == 200
    assert len(resp.json()) >= 2


def test_list_employees_filter_active(client: TestClient, auth_headers: dict):
    _create_emp(client, auth_headers, code="E020")
    resp = client.get("/api/v1/employees?active=true", headers=auth_headers)
    assert resp.status_code == 200
    for emp in resp.json():
        assert emp["is_active"] is True


def test_list_employees_search(client: TestClient, auth_headers: dict):
    _create_emp(client, auth_headers, code="E030", name="Zulkifli")
    resp = client.get("/api/v1/employees?search=Zulkifli", headers=auth_headers)
    assert resp.status_code == 200
    assert any("Zulkifli" in e["full_name"] for e in resp.json())


def test_get_employee(client: TestClient, auth_headers: dict):
    r = _create_emp(client, auth_headers, code="E040")
    emp_id = r.json()["id"]
    resp = client.get(f"/api/v1/employees/{emp_id}", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["id"] == emp_id


def test_get_employee_not_found(client: TestClient, auth_headers: dict):
    resp = client.get("/api/v1/employees/999999", headers=auth_headers)
    assert resp.status_code == 404
    assert resp.json()["code"] == "NOT_FOUND"


def test_patch_employee(client: TestClient, auth_headers: dict):
    r = _create_emp(client, auth_headers, code="E050", name="Old Name")
    emp_id = r.json()["id"]
    resp = client.patch(
        f"/api/v1/employees/{emp_id}",
        json={"full_name": "New Name", "position": "Manager"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["full_name"] == "New Name"
    assert resp.json()["position"] == "Manager"


def test_patch_position_to_empty(client: TestClient, auth_headers: dict):
    r = _create_emp(client, auth_headers, code="E051", position="Staff")
    emp_id = r.json()["id"]
    resp = client.patch(
        f"/api/v1/employees/{emp_id}",
        json={"position": ""},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    # position always string
    assert isinstance(resp.json()["position"], str)


def test_delete_employee_soft(client: TestClient, auth_headers: dict):
    r = _create_emp(client, auth_headers, code="E060")
    emp_id = r.json()["id"]
    resp = client.delete(f"/api/v1/employees/{emp_id}", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["is_active"] is False
    # Must return the employee object
    assert body["id"] == emp_id


def test_reactivate_employee(client: TestClient, auth_headers: dict):
    r = _create_emp(client, auth_headers, code="E070")
    emp_id = r.json()["id"]
    client.delete(f"/api/v1/employees/{emp_id}", headers=auth_headers)
    resp = client.patch(
        f"/api/v1/employees/{emp_id}",
        json={"is_active": True},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is True


def test_employees_require_auth(client: TestClient):
    resp = client.get("/api/v1/employees")
    assert resp.status_code == 401


def test_next_code_and_auto_generate_employee_code(client: TestClient, auth_headers: dict):
    # Empty or after non-EMP codes -> starts at EMP001 or continues from highest EMP<digits>
    preview0 = client.get("/api/v1/employees/next-code", headers=auth_headers)
    assert preview0.status_code == 200
    assert preview0.json()["employee_code"] == "EMP001"

    # Seed mixed padding like EMP0004 alongside standard EMP codes
    _create_emp(client, auth_headers, code="EMP001", name="Satu")
    _create_emp(client, auth_headers, code="EMP0004", name="Empat")

    preview1 = client.get("/api/v1/employees/next-code", headers=auth_headers)
    assert preview1.status_code == 200
    assert preview1.json()["employee_code"] == "EMP005"

    # Omit employee_code -> auto-assigned EMP005
    r_auto1 = client.post(
        "/api/v1/employees",
        json={"full_name": "Lima", "position": "Engineer"},
        headers=auth_headers,
    )
    assert r_auto1.status_code == 201
    assert r_auto1.json()["employee_code"] == "EMP005"

    # Empty/whitespace employee_code -> auto-assigned EMP006
    r_auto2 = client.post(
        "/api/v1/employees",
        json={"employee_code": "   ", "full_name": "Enam"},
        headers=auth_headers,
    )
    assert r_auto2.status_code == 201
    assert r_auto2.json()["employee_code"] == "EMP006"


def test_create_employee_blank_name_rejected(client: TestClient, auth_headers: dict):
    resp = client.post(
        "/api/v1/employees",
        json={"full_name": "   "},
        headers=auth_headers,
    )
    assert resp.status_code == 422
    assert resp.json()["code"] == "VALIDATION_ERROR"


def test_delete_employee_permanent_removes_record_and_dependencies(
    client: TestClient, auth_headers: dict
):
    from datetime import datetime, timezone
    from unittest.mock import patch

    import numpy as np

    from app.db.models import AttendanceRecord, FaceEmbedding
    from app.db.session import SessionLocal

    r = _create_emp(client, auth_headers, code="EMP099", name="Hapus Saya")
    emp_id = r.json()["id"]

    db = SessionLocal()
    try:
        db.add(
            FaceEmbedding(
                employee_id=emp_id,
                embedding=np.zeros(512, dtype=np.float32).tobytes(),
                pose="front",
            )
        )
        db.add(
            AttendanceRecord(
                employee_id=emp_id,
                work_date="2026-12-27",
                check_in_at=datetime.now(tz=timezone.utc),
            )
        )
        db.commit()

        with patch.object(client.app.state.embedding_cache, "refresh") as refresh_mock:
            del_resp = client.delete(
                f"/api/v1/employees/{emp_id}?permanent=true",
                headers=auth_headers,
            )
        assert del_resp.status_code == 200
        assert del_resp.json()["id"] == emp_id
        refresh_mock.assert_called_once()

        assert client.get(f"/api/v1/employees/{emp_id}", headers=auth_headers).status_code == 404
        assert db.query(FaceEmbedding).filter_by(employee_id=emp_id).count() == 0
        assert db.query(AttendanceRecord).filter_by(employee_id=emp_id).count() == 0
    finally:
        db.close()


def test_soft_delete_and_reactivate_refresh_embedding_cache(
    client: TestClient, auth_headers: dict
):
    from unittest.mock import patch

    r = _create_emp(client, auth_headers, code="EMP088", name="Cache Sync")
    emp_id = r.json()["id"]

    with patch.object(client.app.state.embedding_cache, "refresh") as refresh_mock:
        r_del = client.delete(f"/api/v1/employees/{emp_id}", headers=auth_headers)
        assert r_del.status_code == 200
        assert r_del.json()["is_active"] is False

        r_act = client.patch(
            f"/api/v1/employees/{emp_id}",
            json={"is_active": True},
            headers=auth_headers,
        )
        assert r_act.status_code == 200
        assert r_act.json()["is_active"] is True

        assert refresh_mock.call_count == 2
