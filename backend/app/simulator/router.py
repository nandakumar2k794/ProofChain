import json
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustodyTransfer, Organisation, Product, SimulatorResult, User
from app.schemas import ProductVerifyRequest, SimulatorResultResponse, TransferCreateRequest
from app.security.auth import get_current_user, require_roles
from app.services.audit_service import log_audit_event
from app.services.product_service import verify_product
from app.services.transfer_service import initiate_transfer
from seed import seed_database

router = APIRouter(prefix="/api/simulator", tags=["Attack Simulator"])


def _record_result(
    db: Session,
    test_key: str,
    attack_name: str,
    expected_outcome: str,
    actual_outcome: str,
    passed: bool,
    start_time: float,
    details: str,
    target_product: Optional[str] = None,
    attack_request: Optional[Dict[str, Any]] = None,
    validation_steps: Optional[List[str]] = None,
    security_mechanism: Optional[str] = None,
    actual_response: Optional[Dict[str, Any]] = None,
    legitimate_comparison: Optional[Dict[str, Any]] = None,
) -> SimulatorResultResponse:
    elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
    res = SimulatorResult(
        run_id=f"SIM-{uuid.uuid4().hex[:8].upper()}",
        test_key=test_key,
        attack_name=attack_name,
        expected_outcome=expected_outcome,
        actual_outcome=actual_outcome,
        passed=passed,
        execution_time_ms=elapsed_ms,
        details=details,
        target_product=target_product,
        attack_request_json=json.dumps(attack_request) if attack_request else None,
        validation_steps_json=json.dumps(validation_steps) if validation_steps else None,
        security_mechanism=security_mechanism,
        actual_response_json=json.dumps(actual_response) if actual_response else None,
        legitimate_comparison_json=json.dumps(legitimate_comparison) if legitimate_comparison else None,
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return _to_response(res)


def _to_response(r: SimulatorResult) -> SimulatorResultResponse:
    return SimulatorResultResponse(
        run_id=r.run_id,
        test_key=r.test_key,
        attack_name=r.attack_name,
        expected_outcome=r.expected_outcome,
        actual_outcome=r.actual_outcome,
        passed=r.passed,
        execution_time_ms=r.execution_time_ms,
        details=r.details,
        target_product=r.target_product,
        attack_request_json=r.attack_request_json,
        validation_steps_json=r.validation_steps_json,
        security_mechanism=r.security_mechanism,
        actual_response_json=r.actual_response_json,
        legitimate_comparison_json=r.legitimate_comparison_json,
        created_at=r.created_at,
    )


@router.post("/tamper-signature", response_model=SimulatorResultResponse)
def sim_tamper_signature(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    product = db.query(Product).order_by(Product.id.asc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="No products available in database.")

    # Real legitimate baseline check
    legit_res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="Baseline Legitimate Verification",
        ),
        current_user=current_user,
    )

    tampered = {"batch_number": "FORGED-BATCH-999", "expiry_date": "2099-12-31"}
    res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            tampered_fields=tampered,
            location="Attack Simulator — Payload Tamper Probe",
        ),
        current_user=current_user,
    )
    actual = "INVALID SIGNATURE" if (res.status == "INVALID" and not res.signature_valid) else res.status
    return _record_result(
        db=db,
        test_key="tamper-signature",
        attack_name="TEST 1 — Modified QR Payload",
        expected_outcome="INVALID SIGNATURE",
        actual_outcome=actual,
        passed=(actual == "INVALID SIGNATURE"),
        start_time=start,
        details=res.message,
        target_product=product.product_id,
        attack_request={"product_id": product.product_id, "tampered_fields": tampered},
        validation_steps=[
            "Reconstruct canonical JSON payload from submitted fields",
            "Fetch manufacturer Ed25519 public key from key registry",
            "Verify Ed25519 signature against reconstructed payload",
            "Compare canonical payload against signed identity record",
        ],
        security_mechanism="Ed25519 Asymmetric Signature Verification",
        actual_response={"status": res.status, "signature_valid": res.signature_valid, "message": res.message},
        legitimate_comparison={
            "legitimate_action": f"Verify unmodified {product.product_id} payload",
            "legitimate_result": f"{legit_res.status} (signature_valid={legit_res.signature_valid})",
            "malicious_action": "Alter batch_number to FORGED-BATCH-999 & expiry_date to 2099-12-31",
            "malicious_result": f"{res.status} — {actual}",
        },
    )


@router.post("/unauthorised-transfer", response_model=SimulatorResultResponse)
def sim_unauthorised_transfer(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    start = time.perf_counter()
    product = db.query(Product).order_by(Product.id.asc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="No products available in database.")

    impostor = (
        db.query(User)
        .filter(User.organisation_id != product.current_custodian_id, User.role != "ADMIN")
        .first()
    )
    recipient = (
        db.query(Organisation)
        .filter(Organisation.id != product.current_custodian_id, Organisation.role != "ADMIN")
        .first()
    )
    if not impostor or not recipient:
        raise HTTPException(status_code=400, detail="Insufficient demo organisations for simulation.")

    actual = "TRANSFER ALLOWED"
    details = "Transfer unexpectedly succeeded."
    status_code = 200
    try:
        initiate_transfer(
            db=db,
            user=impostor,
            req=TransferCreateRequest(
                product_id=product.product_id,
                recipient_org_id=recipient.id,
                notes="Simulated unauthorised custody transfer",
            ),
        )
    except HTTPException as exc:
        status_code = exc.status_code
        if exc.status_code in (400, 403):
            actual = "TRANSFER BLOCKED"
            details = str(exc.detail)
        else:
            actual = f"HTTP {exc.status_code}"
            details = str(exc.detail)

    return _record_result(
        db=db,
        test_key="unauthorised-transfer",
        attack_name="TEST 2 — Unauthorised Custody Transfer",
        expected_outcome="TRANSFER BLOCKED",
        actual_outcome=actual,
        passed=(actual == "TRANSFER BLOCKED"),
        start_time=start,
        details=details,
        target_product=product.product_id,
        attack_request={
            "product_id": product.product_id,
            "impostor_org": impostor.organisation.name if impostor.organisation else impostor.role,
            "recipient_org": recipient.name,
        },
        validation_steps=[
            "Authenticate sender JWT and resolve organisation",
            "Check product.current_custodian_id == sender_org.id",
            "Validate state-machine transition (MFG -> DST -> TRN -> RTL)",
            "Block request, record BLOCKED transfer, emit SecurityAlert",
        ],
        security_mechanism="Custodian Ownership Check & State-Machine RBAC",
        actual_response={"http_status": status_code, "outcome": actual, "detail": details},
        legitimate_comparison={
            "legitimate_action": f"Transfer initiated by current custodian ({product.current_custodian.name})",
            "legitimate_result": "ACCEPTED / PENDING (Signed & Hash-Linked)",
            "malicious_action": f"Transfer initiated by non-custodian ({impostor.role})",
            "malicious_result": f"HTTP {status_code} — {actual}",
        },
    )


@router.post("/replay-transfer", response_model=SimulatorResultResponse)
def sim_replay_transfer(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    start = time.perf_counter()
    existing_transfer = db.query(CustodyTransfer).first()
    if not existing_transfer:
        raise HTTPException(status_code=404, detail="No existing transfer found to replay.")

    sender_user = db.query(User).filter(User.organisation_id == existing_transfer.sender_org_id).first()
    if not sender_user:
        sender_user = db.query(User).first()

    actual = "REPLAY ACCEPTED"
    details = "Replayed event unexpectedly succeeded."
    status_code = 200
    try:
        initiate_transfer(
            db=db,
            user=sender_user,
            req=TransferCreateRequest(
                product_id=existing_transfer.product_id,
                recipient_org_id=existing_transfer.recipient_org_id,
                event_id=existing_transfer.event_id,
                notes="Simulated replay attack with duplicate event_id",
            ),
        )
    except HTTPException as exc:
        status_code = exc.status_code
        if exc.status_code == 409:
            actual = "DUPLICATE EVENT REJECTED"
            details = str(exc.detail)
        else:
            actual = f"HTTP {exc.status_code}"
            details = str(exc.detail)

    return _record_result(
        db=db,
        test_key="replay-transfer",
        attack_name="TEST 3 — Replay Attack",
        expected_outcome="DUPLICATE EVENT REJECTED",
        actual_outcome=actual,
        passed=(actual == "DUPLICATE EVENT REJECTED"),
        start_time=start,
        details=details,
        target_product=existing_transfer.product_id,
        attack_request={
            "product_id": existing_transfer.product_id,
            "replayed_event_id": existing_transfer.event_id,
        },
        validation_steps=[
            "Extract unique event_id from transfer payload",
            "Query CustodyTransfer ledger for existing event_id",
            "Detect duplicate event_id and reject with HTTP 409 Conflict",
            "Emit CRITICAL REPLAY_ATTACK SecurityAlert",
        ],
        security_mechanism="Unique Event-ID Idempotency & Replay Protection",
        actual_response={"http_status": status_code, "outcome": actual, "detail": details},
        legitimate_comparison={
            "legitimate_action": f"First submission of unique event_id ({existing_transfer.event_id})",
            "legitimate_result": "Processed & recorded in ledger",
            "malicious_action": f"Re-submit identical event_id ({existing_transfer.event_id})",
            "malicious_result": f"HTTP {status_code} — {actual}",
        },
    )


@router.post("/duplicate-scan", response_model=SimulatorResultResponse)
def sim_duplicate_scan(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    product = db.query(Product).order_by(Product.id.desc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="No products available in database.")

    t1 = datetime.now(timezone.utc)
    t2 = t1 + timedelta(seconds=25)

    res1 = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="Mumbai Bhiwandi Hub, Maharashtra",
            latitude=19.0760,
            longitude=72.8777,
            simulated_timestamp=t1,
        ),
        current_user=current_user,
    )
    res2 = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="New Delhi Terminal, Delhi",
            latitude=28.6139,
            longitude=77.2090,
            simulated_timestamp=t2,
        ),
        current_user=current_user,
    )

    actual = "SUSPICIOUS ACTIVITY ALERT" if res2.status == "SUSPICIOUS" else res2.status
    return _record_result(
        db=db,
        test_key="duplicate-scan",
        attack_name="TEST 4 — Duplicate QR Scan",
        expected_outcome="SUSPICIOUS ACTIVITY ALERT",
        actual_outcome=actual,
        passed=(actual == "SUSPICIOUS ACTIVITY ALERT"),
        start_time=start,
        details=res2.message,
        target_product=product.product_id,
        attack_request={
            "product_id": product.product_id,
            "scan_1": "Mumbai (19.08, 72.88) at T+0s",
            "scan_2": "New Delhi (28.61, 77.21) at T+25s",
        },
        validation_steps=[
            "Verify Ed25519 signature (valid identity)",
            "Compute Haversine distance between Mumbai and New Delhi (~1,148 km)",
            "Calculate implied travel speed (> 800 km/h threshold)",
            "Flag product as SUSPICIOUS and emit GEOGRAPHICAL_INCONSISTENCY alert",
        ],
        security_mechanism="Behavioural Anomaly & Impossible-Travel Detection",
        actual_response={"status": res2.status, "alerts_triggered": len(res2.alerts_triggered), "message": res2.message},
        legitimate_comparison={
            "legitimate_action": "Single scan at Mumbai Bhiwandi Hub (19.08, 72.88)",
            "legitimate_result": f"{res1.status}",
            "malicious_action": "Cloned QR scanned in New Delhi 25 seconds later",
            "malicious_result": f"{res2.status} — {actual}",
        },
    )


@router.post("/unknown-product", response_model=SimulatorResultResponse)
def sim_unknown_product(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    fake_id = f"MED-FAKE-{uuid.uuid4().hex[:4].upper()}"
    res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=fake_id,
            location="Attack Simulator — Counterfeit ID Check",
        ),
        current_user=current_user,
    )
    actual = "UNKNOWN PRODUCT" if (res.status == "INVALID" and not res.product_exists) else res.status
    return _record_result(
        db=db,
        test_key="unknown-product",
        attack_name="TEST 5 — Unknown Product",
        expected_outcome="UNKNOWN PRODUCT",
        actual_outcome=actual,
        passed=(actual == "UNKNOWN PRODUCT"),
        start_time=start,
        details=res.message,
        target_product=fake_id,
        attack_request={"product_id": fake_id, "location": "Counterfeit ID Check"},
        validation_steps=[
            f"Query Product registry for '{fake_id}'",
            "Confirm no registered product or Ed25519 signature exists",
            "Return INVALID status and emit HIGH UNKNOWN_PRODUCT alert",
        ],
        security_mechanism="Cryptographic Product Registry Lookup",
        actual_response={"status": res.status, "product_exists": res.product_exists, "message": res.message},
        legitimate_comparison={
            "legitimate_action": "Verify registered product MED-0901",
            "legitimate_result": "VERIFIED (Found in Registry + Valid Signature)",
            "malicious_action": f"Verify unregistered counterfeit ID {fake_id}",
            "malicious_result": f"{res.status} — {actual}",
        },
    )


@router.get("/results", response_model=List[SimulatorResultResponse])
def get_simulator_results(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.query(SimulatorResult).order_by(SimulatorResult.created_at.desc()).limit(50).all()
    return [_to_response(r) for r in rows]


@router.post("/reset")
def reset_demo_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    seed_database(db, force_reset=True)
    log_audit_event(
        db=db,
        action="DEMO_DATA_RESET",
        resource_type="DATABASE",
        resource_id="ALL",
        outcome="SUCCESS",
        details="Demonstration dataset restored to initial seeded state.",
        user=current_user,
        commit=True,
    )
    return {"status": "ok", "message": "Demo database reset to initial seeded state."}
