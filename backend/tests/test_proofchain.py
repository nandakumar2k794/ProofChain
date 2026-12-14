import json
import os
import sys
import tempfile

import pytest
from fastapi.testclient import TestClient

# Ensure backend directory is on path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# Use a fresh temp SQLite database for tests
_test_db_fd, _test_db_path = tempfile.mkstemp(suffix=".db")
os.close(_test_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_test_db_path}"

from app.main import app  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from seed import seed_database  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, force_reset=True)
    finally:
        db.close()

    with TestClient(app) as c:
        yield c

    engine.dispose()
    if os.path.exists(_test_db_path):
        os.remove(_test_db_path)


def login_as(client: TestClient, email: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": "ProofChain@2026"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_auth(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"

    # Unauthenticated access rejected
    assert client.get("/api/products").status_code == 401

    # Login as manufacturer
    tok = login_as(client, "manufacturer@proofchain.demo")
    me = client.get("/api/auth/me", headers=auth_headers(tok))
    assert me.status_code == 200
    assert me.json()["role"] == "MANUFACTURER"


def test_full_hackathon_demo_journey_med_1001(client: TestClient):
    mfg_tok = login_as(client, "manufacturer@proofchain.demo")
    dst_tok = login_as(client, "distributor@proofchain.demo")
    trn_tok = login_as(client, "transporter@proofchain.demo")
    rtl_tok = login_as(client, "retailer@proofchain.demo")

    # Non-manufacturer cannot register product (RBAC check)
    bad_reg = client.post(
        "/api/products",
        json={
            "product_id": "MED-1001",
            "name": "Unauthorized Med",
            "batch_number": "BT-BAD",
            "category": "Test",
            "manufacturing_date": "2026-12-01",
            "expiry_date": "2028-12-01",
        },
        headers=auth_headers(dst_tok),
    )
    assert bad_reg.status_code == 403

    # Manufacturer registers MED-1001
    reg = client.post(
        "/api/products",
        json={
            "product_id": "MED-1001",
            "name": "NeuroCare 100mg Vial",
            "batch_number": "BT-2026-1001",
            "category": "Neurology",
            "manufacturing_date": "2026-12-10",
            "expiry_date": "2028-12-10",
            "description": "Hackathon live demo batch",
        },
        headers=auth_headers(mfg_tok),
    )
    assert reg.status_code == 201, reg.text
    assert reg.json()["product_id"] == "MED-1001"

    # Fetch QR code
    qr = client.get("/api/products/MED-1001/qr", headers=auth_headers(mfg_tok))
    assert qr.status_code == 200
    qr_data = qr.json()
    assert qr_data["qr_image_base64"].startswith("data:image/png;base64,")

    # Lookup org IDs
    orgs = client.get("/api/organisations", headers=auth_headers(mfg_tok)).json()
    org_by_role = {o["role"]: o["id"] for o in orgs}

    # 1. Manufacturer -> Distributor
    t1 = client.post(
        "/api/transfers",
        json={"product_id": "MED-1001", "recipient_org_id": org_by_role["DISTRIBUTOR"]},
        headers=auth_headers(mfg_tok),
    )
    assert t1.status_code == 201, t1.text
    t1_id = t1.json()["transfer_id"]
    a1 = client.post(f"/api/transfers/{t1_id}/accept", json={}, headers=auth_headers(dst_tok))
    assert a1.status_code == 200
    assert a1.json()["status"] == "ACCEPTED"

    # 2. Distributor -> Transporter
    t2 = client.post(
        "/api/transfers",
        json={"product_id": "MED-1001", "recipient_org_id": org_by_role["TRANSPORTER"]},
        headers=auth_headers(dst_tok),
    )
    assert t2.status_code == 201, t2.text
    t2_id = t2.json()["transfer_id"]
    a2 = client.post(f"/api/transfers/{t2_id}/accept", json={}, headers=auth_headers(trn_tok))
    assert a2.status_code == 200

    # 3. Transporter -> Retailer
    t3 = client.post(
        "/api/transfers",
        json={"product_id": "MED-1001", "recipient_org_id": org_by_role["RETAILER"]},
        headers=auth_headers(trn_tok),
    )
    assert t3.status_code == 201, t3.text
    t3_id = t3.json()["transfer_id"]
    a3 = client.post(f"/api/transfers/{t3_id}/accept", json={}, headers=auth_headers(rtl_tok))
    assert a3.status_code == 200

    # Verify MED-1001 via QR payload as Retailer
    ver = client.post(
        "/api/products/verify",
        json={"qr_payload": qr_data["qr_payload_json"], "location": "CityCare Pharmacy London"},
        headers=auth_headers(rtl_tok),
    )
    assert ver.status_code == 200, ver.text
    vdata = ver.json()
    assert vdata["status"] == "VERIFIED"
    assert vdata["signature_valid"] is True
    assert vdata["custody_consistent"] is True
    assert len(vdata["custody_history"]) == 4

    # Verify tampered QR payload fails signature verification
    tampered_obj = json.loads(qr_data["qr_payload_json"])
    tampered_obj["batch_number"] = "FORGED-999"
    bad_ver = client.post(
        "/api/products/verify",
        json={"qr_payload": json.dumps(tampered_obj), "location": "Tamper Test"},
        headers=auth_headers(rtl_tok),
    )
    assert bad_ver.status_code == 200
    assert bad_ver.json()["status"] == "INVALID"
    assert bad_ver.json()["signature_valid"] is False


def test_attack_simulator_and_dashboard(client: TestClient):
    admin_tok = login_as(client, "admin@proofchain.demo")

    for endpoint, expected in [
        ("/api/simulator/tamper-signature", "INVALID SIGNATURE"),
        ("/api/simulator/unauthorised-transfer", "TRANSFER BLOCKED"),
        ("/api/simulator/replay-transfer", "DUPLICATE EVENT REJECTED"),
        ("/api/simulator/duplicate-scan", "SUSPICIOUS ACTIVITY ALERT"),
        ("/api/simulator/unknown-product", "UNKNOWN PRODUCT"),
    ]:
        r = client.post(endpoint, headers=auth_headers(admin_tok))
        assert r.status_code == 200, f"{endpoint} failed: {r.text}"
        data = r.json()
        assert data["expected_outcome"] == expected
        assert data["actual_outcome"] == expected
        assert data["passed"] is True

    # Dashboard stats & activity
    stats = client.get("/api/dashboard/stats", headers=auth_headers(admin_tok))
    assert stats.status_code == 200
    assert stats.json()["total_products"] >= 3

    activity = client.get("/api/dashboard/activity", headers=auth_headers(admin_tok))
    assert activity.status_code == 200
    assert len(activity.json()) > 0

    # Security alerts & resolve
    alerts = client.get("/api/security/alerts", headers=auth_headers(admin_tok)).json()
    assert len(alerts) > 0
    open_alert = next((a for a in alerts if a["status"] == "OPEN"), None)
    if open_alert:
        res = client.post(
            f"/api/security/alerts/{open_alert['alert_id']}/resolve",
            json={"status": "RESOLVED"},
            headers=auth_headers(admin_tok),
        )
        assert res.status_code == 200
        assert res.json()["status"] == "RESOLVED"

    # Reset demo data (admin only)
    reset = client.post("/api/simulator/reset", headers=auth_headers(admin_tok))
    assert reset.status_code == 200
