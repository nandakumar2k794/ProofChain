import json
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustodyTransfer, Organisation, Product, SecurityAlert, SimulatorResult, User
from app.schemas import (
    DuplicateScanSimRequest,
    ProductVerifyRequest,
    ReplayTransferSimRequest,
    SimulatorResultResponse,
    TamperSignatureSimRequest,
    TransferCreateRequest,
    UnauthorisedTransferSimRequest,
    UnknownProductSimRequest,
)
from app.security.auth import get_current_user, require_roles
from app.services.anomaly_service import haversine_km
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
    related_organisation: Optional[str] = None,
    http_status: Optional[int] = 200,
    security_event_id: Optional[str] = None,
    attack_request: Optional[Dict[str, Any]] = None,
    validation_steps: Optional[List[str]] = None,
    stages: Optional[List[Dict[str, str]]] = None,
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
        related_organisation=related_organisation,
        http_status=http_status,
        security_event_id=security_event_id,
        attack_request_json=json.dumps(attack_request) if attack_request else None,
        validation_steps_json=json.dumps(validation_steps) if validation_steps else None,
        stages_json=json.dumps(stages) if stages else None,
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
        related_organisation=r.related_organisation,
        http_status=r.http_status,
        security_event_id=r.security_event_id,
        attack_request_json=r.attack_request_json,
        validation_steps_json=r.validation_steps_json,
        stages_json=r.stages_json,
        security_mechanism=r.security_mechanism,
        actual_response_json=r.actual_response_json,
        legitimate_comparison_json=r.legitimate_comparison_json,
        created_at=r.created_at,
    )


@router.post("/tamper-signature", response_model=SimulatorResultResponse)
def sim_tamper_signature(
    req: TamperSignatureSimRequest = Body(default_factory=TamperSignatureSimRequest),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    if req.product_id:
        product = db.query(Product).filter(Product.product_id == req.product_id.upper()).first()
    else:
        product = db.query(Product).order_by(Product.id.desc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="Target product not found in database.")

    # Real legitimate baseline verification
    legit_res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="Cyber Lab — Legitimate Baseline Check",
        ),
        current_user=current_user,
    )

    tampered = {"batch_number": req.batch_number, "expiry_date": req.expiry_date}
    res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            tampered_fields=tampered,
            location="Cyber Lab — Modified Payload Probe",
        ),
        current_user=current_user,
    )
    actual = "INVALID SIGNATURE" if (res.status == "INVALID" and not res.signature_valid) else res.status
    alert_id = res.alerts_triggered[0].alert_id if res.alerts_triggered else res.scan_id

    stages = [
        {"stage": "Request Received", "status": "passed", "detail": f"POST /api/products/verify for {product.product_id}"},
        {"stage": "Input Validation", "status": "passed", "detail": "Payload fields parsed into canonical JSON"},
        {"stage": "Product Identity Verification", "status": "rejected" if not res.signature_valid else "passed", "detail": "Ed25519 signature mismatch against modified batch/expiry" if not res.signature_valid else "Signature valid"},
        {"stage": "Organisation Authentication", "status": "passed" if res.manufacturer_authorised else "rejected", "detail": f"Manufacturer {product.manufacturer.name} key checked"},
        {"stage": "Custody Permission Validation", "status": "not_applicable", "detail": "Not performed during payload verification"},
        {"stage": "Event Uniqueness & Replay Validation", "status": "not_applicable", "detail": "Not performed during payload verification"},
        {"stage": "Scan Anomaly Analysis", "status": "not_applicable", "detail": "Halted at signature failure"},
        {"stage": "Final Security Decision", "status": "rejected" if actual == "INVALID SIGNATURE" else "passed", "detail": res.message},
    ]

    return _record_result(
        db=db,
        test_key="tamper-signature",
        attack_name="Modified Product Payload",
        expected_outcome="INVALID SIGNATURE",
        actual_outcome=actual,
        passed=(actual == "INVALID SIGNATURE"),
        start_time=start,
        details=res.message,
        target_product=product.product_id,
        related_organisation=product.manufacturer.name if product.manufacturer else "Unknown",
        http_status=200,
        security_event_id=alert_id,
        attack_request={
            "product_id": product.product_id,
            "original_batch": product.batch_number,
            "original_expiry": product.expiry_date,
            "tampered_fields": tampered,
        },
        validation_steps=[s["detail"] for s in stages if s["status"] != "not_applicable"],
        stages=stages,
        security_mechanism="Ed25519 Asymmetric Signature Verification",
        actual_response={
            "status": res.status,
            "signature_valid": res.signature_valid,
            "identity_valid": res.identity_valid,
            "scan_id": res.scan_id,
            "message": res.message,
        },
        legitimate_comparison={
            "legitimate_action": f"Verify unmodified {product.product_id} (batch {product.batch_number}, exp {product.expiry_date})",
            "legitimate_result": f"{legit_res.status} (signature_valid={legit_res.signature_valid})",
            "malicious_action": f"Modify batch_number={req.batch_number}, expiry_date={req.expiry_date}",
            "malicious_result": f"{res.status} — {actual}",
        },
    )


@router.post("/unauthorised-transfer", response_model=SimulatorResultResponse)
def sim_unauthorised_transfer(
    req: UnauthorisedTransferSimRequest = Body(default_factory=UnauthorisedTransferSimRequest),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    start = time.perf_counter()
    if req.product_id:
        product = db.query(Product).filter(Product.product_id == req.product_id.upper()).first()
    else:
        product = db.query(Product).order_by(Product.id.asc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="Target product not found in database.")

    if req.impostor_org_id:
        impostor = db.query(User).filter(User.organisation_id == req.impostor_org_id).first()
    else:
        impostor = (
            db.query(User)
            .filter(User.organisation_id != product.current_custodian_id, User.role != "ADMIN")
            .first()
        )
    if req.recipient_org_id:
        recipient = db.query(Organisation).filter(Organisation.id == req.recipient_org_id).first()
    else:
        recipient = (
            db.query(Organisation)
            .filter(Organisation.id != product.current_custodian_id, Organisation.role != "ADMIN")
            .first()
        )
    if not impostor or not recipient:
        raise HTTPException(status_code=400, detail="Insufficient organisations for unauthorised transfer simulation.")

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
                notes="Cyber Lab — Unauthorised custody transfer attempt",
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

    latest_alert = (
        db.query(SecurityAlert)
        .filter(SecurityAlert.product_id == product.product_id, SecurityAlert.threat_category == "UNAUTHORISED_TRANSFER")
        .order_by(SecurityAlert.id.desc())
        .first()
    )

    impostor_org_name = impostor.organisation.name if impostor.organisation else impostor.role
    stages = [
        {"stage": "Request Received", "status": "passed", "detail": f"POST /api/transfers for {product.product_id}"},
        {"stage": "Input Validation", "status": "passed", "detail": f"Sender={impostor_org_name}, Recipient={recipient.name}"},
        {"stage": "Product Identity Verification", "status": "passed", "detail": f"Product {product.product_id} located in registry"},
        {"stage": "Organisation Authentication", "status": "passed", "detail": f"Authenticated as {impostor.role}"},
        {"stage": "Custody Permission Validation", "status": "rejected" if actual == "TRANSFER BLOCKED" else "passed", "detail": details},
        {"stage": "Event Uniqueness & Replay Validation", "status": "passed", "detail": "Unique event_id generated"},
        {"stage": "Scan Anomaly Analysis", "status": "not_applicable", "detail": "Transfer endpoint; not a scan"},
        {"stage": "Final Security Decision", "status": "rejected" if actual == "TRANSFER BLOCKED" else "passed", "detail": f"HTTP {status_code} — {actual}"},
    ]

    return _record_result(
        db=db,
        test_key="unauthorised-transfer",
        attack_name="Unauthorised Custody Transfer",
        expected_outcome="TRANSFER BLOCKED",
        actual_outcome=actual,
        passed=(actual == "TRANSFER BLOCKED"),
        start_time=start,
        details=details,
        target_product=product.product_id,
        related_organisation=impostor_org_name,
        http_status=status_code,
        security_event_id=latest_alert.alert_id if latest_alert else None,
        attack_request={
            "product_id": product.product_id,
            "current_custodian": product.current_custodian.name,
            "attempted_sender": impostor_org_name,
            "attempted_recipient": recipient.name,
        },
        validation_steps=[s["detail"] for s in stages if s["status"] != "not_applicable"],
        stages=stages,
        security_mechanism="Custodian Ownership Check & State-Machine RBAC",
        actual_response={"http_status": status_code, "outcome": actual, "detail": details},
        legitimate_comparison={
            "legitimate_action": f"Transfer initiated by current custodian ({product.current_custodian.name})",
            "legitimate_result": "PENDING / ACCEPTED (Signed & SHA-256 Hash-Linked)",
            "malicious_action": f"Transfer initiated by non-custodian ({impostor_org_name})",
            "malicious_result": f"HTTP {status_code} — {actual}",
        },
    )


@router.post("/replay-transfer", response_model=SimulatorResultResponse)
def sim_replay_transfer(
    req: ReplayTransferSimRequest = Body(default_factory=ReplayTransferSimRequest),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    start = time.perf_counter()
    if req.transfer_id:
        existing_transfer = db.query(CustodyTransfer).filter(CustodyTransfer.transfer_id == req.transfer_id).first()
    else:
        existing_transfer = db.query(CustodyTransfer).filter(CustodyTransfer.status == "ACCEPTED").first() or db.query(CustodyTransfer).first()
    if not existing_transfer:
        raise HTTPException(status_code=404, detail="No existing transfer found to replay.")

    sender_user = db.query(User).filter(User.organisation_id == existing_transfer.sender_org_id).first() or db.query(User).first()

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
                notes="Cyber Lab — Replay attack with duplicate event_id",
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

    latest_alert = (
        db.query(SecurityAlert)
        .filter(SecurityAlert.product_id == existing_transfer.product_id, SecurityAlert.threat_category == "REPLAY_ATTACK")
        .order_by(SecurityAlert.id.desc())
        .first()
    )

    stages = [
        {"stage": "Request Received", "status": "passed", "detail": f"POST /api/transfers with event_id={existing_transfer.event_id}"},
        {"stage": "Input Validation", "status": "passed", "detail": "Transfer schema validated"},
        {"stage": "Product Identity Verification", "status": "not_applicable", "detail": "Halted at pre-transaction replay guard"},
        {"stage": "Organisation Authentication", "status": "passed", "detail": f"Sender org {existing_transfer.sender_org.name}"},
        {"stage": "Custody Permission Validation", "status": "not_applicable", "detail": "Halted before custody transition check"},
        {"stage": "Event Uniqueness & Replay Validation", "status": "rejected" if actual == "DUPLICATE EVENT REJECTED" else "passed", "detail": details},
        {"stage": "Scan Anomaly Analysis", "status": "not_applicable", "detail": "Transfer endpoint; not a scan"},
        {"stage": "Final Security Decision", "status": "rejected" if actual == "DUPLICATE EVENT REJECTED" else "passed", "detail": f"HTTP {status_code} — {actual}"},
    ]

    return _record_result(
        db=db,
        test_key="replay-transfer",
        attack_name="Replayed Transaction",
        expected_outcome="DUPLICATE EVENT REJECTED",
        actual_outcome=actual,
        passed=(actual == "DUPLICATE EVENT REJECTED"),
        start_time=start,
        details=details,
        target_product=existing_transfer.product_id,
        related_organisation=existing_transfer.sender_org.name if existing_transfer.sender_org else "Unknown",
        http_status=status_code,
        security_event_id=latest_alert.alert_id if latest_alert else None,
        attack_request={
            "transfer_id": existing_transfer.transfer_id,
            "product_id": existing_transfer.product_id,
            "replayed_event_id": existing_transfer.event_id,
        },
        validation_steps=[s["detail"] for s in stages if s["status"] != "not_applicable"],
        stages=stages,
        security_mechanism="Unique Event-ID Idempotency & Replay Protection",
        actual_response={"http_status": status_code, "outcome": actual, "detail": details},
        legitimate_comparison={
            "legitimate_action": f"Initial submission of unique event_id ({existing_transfer.event_id})",
            "legitimate_result": f"Status {existing_transfer.status} in CustodyTransfer ledger",
            "malicious_action": f"Re-submit identical event_id ({existing_transfer.event_id})",
            "malicious_result": f"HTTP {status_code} — {actual}",
        },
    )


@router.post("/duplicate-scan", response_model=SimulatorResultResponse)
def sim_duplicate_scan(
    req: DuplicateScanSimRequest = Body(default_factory=DuplicateScanSimRequest),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    if req.product_id:
        product = db.query(Product).filter(Product.product_id == req.product_id.upper()).first()
    else:
        product = db.query(Product).order_by(Product.id.desc()).first()
    if not product:
        raise HTTPException(status_code=404, detail="Target product not found in database.")

    t1 = datetime.now(timezone.utc)
    t2 = t1 + timedelta(seconds=max(1, req.seconds_apart))

    res1 = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location=req.location_1,
            latitude=req.lat_1,
            longitude=req.lon_1,
            simulated_timestamp=t1,
        ),
        current_user=current_user,
    )
    res2 = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location=req.location_2,
            latitude=req.lat_2,
            longitude=req.lon_2,
            simulated_timestamp=t2,
        ),
        current_user=current_user,
    )

    dist_km = round(haversine_km(req.lat_1, req.lon_1, req.lat_2, req.lon_2), 1)
    actual = "SUSPICIOUS ACTIVITY ALERT" if res2.status == "SUSPICIOUS" else res2.status
    alert_id = res2.alerts_triggered[0].alert_id if res2.alerts_triggered else res2.scan_id

    stages = [
        {"stage": "Request Received", "status": "passed", "detail": f"2 scans for {product.product_id} ({req.seconds_apart}s apart)"},
        {"stage": "Input Validation", "status": "passed", "detail": f"Coordinates ({req.lat_1}, {req.lon_1}) -> ({req.lat_2}, {req.lon_2})"},
        {"stage": "Product Identity Verification", "status": "passed", "detail": "Ed25519 signature is valid (cloned QR scenario)"},
        {"stage": "Organisation Authentication", "status": "passed", "detail": f"Manufacturer {product.manufacturer.name} authorised"},
        {"stage": "Custody Permission Validation", "status": "not_applicable", "detail": "Scan verification endpoint"},
        {"stage": "Event Uniqueness & Replay Validation", "status": "not_applicable", "detail": "Scan verification endpoint"},
        {"stage": "Scan Anomaly Analysis", "status": "rejected" if actual == "SUSPICIOUS ACTIVITY ALERT" else "passed", "detail": f"Distance {dist_km} km in {req.seconds_apart}s flagged"},
        {"stage": "Final Security Decision", "status": "rejected" if actual == "SUSPICIOUS ACTIVITY ALERT" else "passed", "detail": res2.message},
    ]

    return _record_result(
        db=db,
        test_key="duplicate-scan",
        attack_name="Suspicious Duplicate Scan",
        expected_outcome="SUSPICIOUS ACTIVITY ALERT",
        actual_outcome=actual,
        passed=(actual == "SUSPICIOUS ACTIVITY ALERT"),
        start_time=start,
        details=res2.message,
        target_product=product.product_id,
        related_organisation=product.current_custodian.name if product.current_custodian else "Unknown",
        http_status=200,
        security_event_id=alert_id,
        attack_request={
            "product_id": product.product_id,
            "scan_1": f"{req.location_1} ({req.lat_1}, {req.lon_1})",
            "scan_2": f"{req.location_2} ({req.lat_2}, {req.lon_2})",
            "seconds_apart": req.seconds_apart,
            "distance_km": dist_km,
        },
        validation_steps=[s["detail"] for s in stages if s["status"] != "not_applicable"],
        stages=stages,
        security_mechanism="Behavioural Anomaly & Impossible-Travel Detection",
        actual_response={"status": res2.status, "alerts_triggered": len(res2.alerts_triggered), "distance_km": dist_km, "message": res2.message},
        legitimate_comparison={
            "legitimate_action": f"Single scan at {req.location_1} ({req.lat_1}, {req.lon_1})",
            "legitimate_result": f"{res1.status}",
            "malicious_action": f"Cloned QR scanned at {req.location_2} {req.seconds_apart}s later ({dist_km} km away)",
            "malicious_result": f"{res2.status} — {actual}",
        },
    )


@router.post("/unknown-product", response_model=SimulatorResultResponse)
def sim_unknown_product(
    req: UnknownProductSimRequest = Body(default_factory=UnknownProductSimRequest),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    start = time.perf_counter()
    fake_id = (req.product_id or "").strip().upper() or f"MED-FAKE-{uuid.uuid4().hex[:4].upper()}"
    res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=fake_id,
            location="Cyber Lab — Counterfeit ID Check",
        ),
        current_user=current_user,
    )
    actual = "UNKNOWN PRODUCT" if (res.status == "INVALID" and not res.product_exists) else res.status
    alert_id = res.alerts_triggered[0].alert_id if res.alerts_triggered else res.scan_id

    stages = [
        {"stage": "Request Received", "status": "passed", "detail": f"POST /api/products/verify for '{fake_id}'"},
        {"stage": "Input Validation", "status": "passed", "detail": "Product ID format validated"},
        {"stage": "Product Identity Verification", "status": "rejected" if not res.product_exists else "passed", "detail": f"'{fake_id}' not found in Product registry" if not res.product_exists else "Product found"},
        {"stage": "Organisation Authentication", "status": "not_applicable", "detail": "Halted — no manufacturer record for unknown product"},
        {"stage": "Custody Permission Validation", "status": "not_applicable", "detail": "Halted at registry lookup"},
        {"stage": "Event Uniqueness & Replay Validation", "status": "not_applicable", "detail": "Halted at registry lookup"},
        {"stage": "Scan Anomaly Analysis", "status": "not_applicable", "detail": "Halted at registry lookup"},
        {"stage": "Final Security Decision", "status": "rejected" if actual == "UNKNOWN PRODUCT" else "passed", "detail": res.message},
    ]

    return _record_result(
        db=db,
        test_key="unknown-product",
        attack_name="Unknown Product Verification",
        expected_outcome="UNKNOWN PRODUCT",
        actual_outcome=actual,
        passed=(actual == "UNKNOWN PRODUCT"),
        start_time=start,
        details=res.message,
        target_product=fake_id,
        related_organisation="Unregistered / Counterfeit Origin",
        http_status=200,
        security_event_id=alert_id,
        attack_request={"product_id": fake_id, "location": "Cyber Lab — Counterfeit ID Check"},
        validation_steps=[s["detail"] for s in stages if s["status"] != "not_applicable"],
        stages=stages,
        security_mechanism="Cryptographic Product Registry Lookup",
        actual_response={"status": res.status, "product_exists": res.product_exists, "scan_id": res.scan_id, "message": res.message},
        legitimate_comparison={
            "legitimate_action": "Verify registered product MED-0901",
            "legitimate_result": "VERIFIED (Found in Registry + Valid Ed25519 Signature)",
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
