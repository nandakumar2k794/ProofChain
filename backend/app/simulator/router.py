import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustodyTransfer, Organisation, Product, SimulatorResult, User
from app.schemas import ProductVerifyRequest, SimulatorResultResponse, TransferCreateRequest
from app.security.auth import get_current_user, require_roles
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
    )
    db.add(res)
    db.commit()
    db.refresh(res)
    return SimulatorResultResponse(
        run_id=res.run_id,
        test_key=res.test_key,
        attack_name=res.attack_name,
        expected_outcome=res.expected_outcome,
        actual_outcome=res.actual_outcome,
        passed=res.passed,
        execution_time_ms=res.execution_time_ms,
        details=res.details,
        created_at=res.created_at,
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

    res = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            tampered_fields={"batch_number": "FORGED-BATCH-999", "expiry_date": "2099-12-31"},
            location="Attack Simulator — Payload Tamper Probe",
        ),
        current_user=current_user,
    )
    actual = "INVALID SIGNATURE" if (res.status == "INVALID" and not res.signature_valid) else res.status
    passed = actual == "INVALID SIGNATURE"
    return _record_result(
        db=db,
        test_key="tamper-signature",
        attack_name="TEST 1 — Modified QR Payload",
        expected_outcome="INVALID SIGNATURE",
        actual_outcome=actual,
        passed=passed,
        start_time=start,
        details=res.message,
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

    # Pick a user whose org is NOT the current custodian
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

    # First scan in Basel, Switzerland
    verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="Basel Checkpoint, Switzerland",
            latitude=47.5596,
            longitude=7.5886,
            simulated_timestamp=t1,
        ),
        current_user=current_user,
    )
    # Second scan 25 seconds later in Tokyo, Japan
    res2 = verify_product(
        db=db,
        req=ProductVerifyRequest(
            product_id=product.product_id,
            location="Tokyo Port Terminal, Japan",
            latitude=35.6762,
            longitude=139.6503,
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
    )


@router.get("/results", response_model=List[SimulatorResultResponse])
def get_simulator_results(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.query(SimulatorResult).order_by(SimulatorResult.created_at.desc()).limit(50).all()
    return [
        SimulatorResultResponse(
            run_id=r.run_id,
            test_key=r.test_key,
            attack_name=r.attack_name,
            expected_outcome=r.expected_outcome,
            actual_outcome=r.actual_outcome,
            passed=r.passed,
            execution_time_ms=r.execution_time_ms,
            details=r.details,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/reset")
def reset_demo_data(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
):
    seed_database(db, force_reset=True)
    return {"status": "ok", "message": "Demo database reset to initial seeded state."}
