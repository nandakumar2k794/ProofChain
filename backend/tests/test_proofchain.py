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

    # Security alerts & resolve with explanation
    alerts = client.get("/api/security/alerts", headers=auth_headers(admin_tok)).json()
    assert len(alerts) > 0
    open_alert = next((a for a in alerts if a["status"] == "OPEN"), None)
    if open_alert:
        res = client.post(
            f"/api/security/alerts/{open_alert['alert_id']}/resolve",
            json={"status": "RESOLVED", "resolution_note": "Verified with warehouse team; false positive."},
            headers=auth_headers(admin_tok),
        )
        assert res.status_code == 200
        assert res.json()["status"] == "RESOLVED"
        assert res.json()["resolution_note"] == "Verified with warehouse team; false positive."

    # Digital Product Passport includes scan_history and alerts
    passport = client.get("/api/products/MED-0901", headers=auth_headers(admin_tok))
    assert passport.status_code == 200
    assert "scan_history" in passport.json()
    assert "alerts" in passport.json()

    # Reset demo data (admin only)
    reset = client.post("/api/simulator/reset", headers=auth_headers(admin_tok))
    assert reset.status_code == 200


def test_key_rotation_revocation_and_audit_logs(client: TestClient):
    admin_tok = login_as(client, "admin@proofchain.demo")
    mfg_tok = login_as(client, "manufacturer@proofchain.demo")

    # List public keys
    keys = client.get("/api/keys", headers=auth_headers(admin_tok)).json()
    mfg_key = next(k for k in keys if k["organisation_role"] == "MANUFACTURER" and k["status"] == "ACTIVE")

    # Rotate manufacturer key
    rot = client.post(f"/api/organisations/{mfg_key['organisation_id']}/rotate-key", headers=auth_headers(admin_tok))
    assert rot.status_code == 200
    new_key = rot.json()
    assert new_key["key_id"] != mfg_key["key_id"]
    assert new_key["status"] == "ACTIVE"

    # Register product with new key
    reg = client.post(
        "/api/products",
        json={
            "product_id": "MED-KEY-TEST",
            "name": "KeyTest Serum",
            "batch_number": "BT-KT-01",
            "category": "Biologics",
            "manufacturing_date": "2026-12-10",
            "expiry_date": "2028-12-10",
        },
        headers=auth_headers(mfg_tok),
    )
    assert reg.status_code == 201
    assert reg.json()["public_key_id"] == new_key["key_id"]

    # Revoke new key -> verification of MED-KEY-TEST must now fail!
    rev = client.post(
        f"/api/keys/{new_key['key_id']}/revoke",
        json={"reason": "Key compromise simulation"},
        headers=auth_headers(admin_tok),
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "REVOKED"

    ver = client.post(
        "/api/products/verify",
        json={"product_id": "MED-KEY-TEST", "location": "Revocation Check"},
        headers=auth_headers(admin_tok),
    )
    assert ver.status_code == 200
    assert ver.json()["status"] == "INVALID"
    assert ver.json()["manufacturer_authorised"] is False

    # Audit logs recorded
    logs = client.get("/api/security/audit-logs", headers=auth_headers(admin_tok)).json()
    actions = [l["action"] for l in logs]
    assert "KEY_ROTATED" in actions
    assert "KEY_REVOKED" in actions

    # Reset demo data cleanly
    assert client.post("/api/simulator/reset", headers=auth_headers(admin_tok)).status_code == 200


def test_parametric_cyber_lab_simulator(client: TestClient):
    admin_tok = login_as(client, "admin@proofchain.demo")

    # Parametric tamper signature
    r1 = client.post(
        "/api/simulator/tamper-signature",
        json={"product_id": "MED-0905", "batch_number": "FORGED-IN-777", "expiry_date": "2035-01-01"},
        headers=auth_headers(admin_tok),
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["target_product"] == "MED-0905"
    assert d1["actual_outcome"] == "INVALID SIGNATURE"
    assert d1["passed"] is True
    assert d1["security_event_id"] is not None
    stages1 = json.loads(d1["stages_json"])
    assert any(s["stage"] == "Product Identity Verification" and s["status"] == "rejected" for s in stages1)

    # Parametric unknown product
    r2 = client.post(
        "/api/simulator/unknown-product",
        json={"product_id": "MED-FAKE-LAB-01"},
        headers=auth_headers(admin_tok),
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["target_product"] == "MED-FAKE-LAB-01"
    assert d2["actual_outcome"] == "UNKNOWN PRODUCT"
    assert d2["passed"] is True

    # Reset demo data cleanly
    assert client.post("/api/simulator/reset", headers=auth_headers(admin_tok)).status_code == 200
