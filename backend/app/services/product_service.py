import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import (
    CustodyEvent,
    Organisation,
    Product,
    ProductScan,
    ProductSignature,
    SecurityAlert,
    SigningKey,
    User,
)
from app.schemas import (
    AlertResponse,
    CustodyEventResponse,
    ProductCreate,
    ProductDetailResponse,
    ProductResponse,
    ProductVerifyRequest,
    ProductVerifyResponse,
    QRCodeResponse,
    ScanResponse,
)
from app.security.crypto import (
    build_product_canonical_payload,
    compute_event_hash,
    generate_qr_code_base64,
    sign_payload,
    verify_signature,
)
from app.services.anomaly_service import create_security_alert, evaluate_scan_anomalies
from app.services.audit_service import log_audit_event


def build_product_response(product: Product) -> ProductResponse:
    return ProductResponse(
        id=product.id,
        product_id=product.product_id,
        name=product.name,
        batch_number=product.batch_number,
        category=product.category,
        manufacturer_id=product.manufacturer_id,
        manufacturer_name=product.manufacturer.name if product.manufacturer else "Unknown",
        manufacturer_code=product.manufacturer.org_code if product.manufacturer else "UNKNOWN",
        manufacturing_date=product.manufacturing_date,
        expiry_date=product.expiry_date,
        description=product.description,
        status=product.status,
        current_custodian_id=product.current_custodian_id,
        current_custodian_name=product.current_custodian.name if product.current_custodian else "Unknown",
        current_custodian_role=product.current_custodian.role if product.current_custodian else "UNKNOWN",
        public_key_id=product.signature.public_key_id if product.signature else None,
        signature_b64=product.signature.signature_b64 if product.signature else None,
        created_at=product.created_at,
    )


def build_custody_event_responses(db: Session, product_id: str) -> List[CustodyEventResponse]:
    events = (
        db.query(CustodyEvent)
        .filter(CustodyEvent.product_id == product_id)
        .order_by(CustodyEvent.timestamp.asc(), CustodyEvent.id.asc())
        .all()
    )
    return [
        CustodyEventResponse(
            id=ev.id,
            event_id=ev.event_id,
            product_id=ev.product_id,
            actor_org_name=ev.actor_org.name if ev.actor_org else "Unknown",
            actor_org_role=ev.actor_org.role if ev.actor_org else "UNKNOWN",
            from_org_name=ev.from_org.name if ev.from_org else None,
            to_org_name=ev.to_org.name if ev.to_org else None,
            event_type=ev.event_type,
            location=ev.location,
            timestamp=ev.timestamp,
            previous_event_hash=ev.previous_event_hash,
            event_hash=ev.event_hash,
            signature_b64=ev.signature_b64,
            notes=ev.notes,
        )
        for ev in events
    ]


def generate_next_product_id(db: Session) -> str:
    existing = db.query(Product.product_id).all()
    max_num = 1000
    for (pid,) in existing:
        if pid.startswith("MED-"):
            suffix = pid.replace("MED-", "")
            if suffix.isdigit():
                val = int(suffix)
                if val > max_num:
                    max_num = val
    return f"MED-{max_num + 1}"


def register_product(db: Session, user: User, data: ProductCreate) -> Product:
    org = db.query(Organisation).filter(Organisation.id == user.organisation_id).first()
    if not org or org.role != "MANUFACTURER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only authorised MANUFACTURER organisations can register products.",
        )
    if not org.is_authorised or not org.private_key_b64 or not org.public_key_b64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Manufacturer organisation lacks an active Ed25519 signing key.",
        )

    product_id = (data.product_id or "").strip().upper() or generate_next_product_id(db)
    if db.query(Product).filter(Product.product_id == product_id).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Product ID '{product_id}' is already registered.",
        )

    canonical_payload = build_product_canonical_payload(
        product_id=product_id,
        name=data.name,
        batch_number=data.batch_number,
        category=data.category,
        manufacturer_org_code=org.org_code,
        manufacturing_date=data.manufacturing_date,
        expiry_date=data.expiry_date,
    )
    signature_b64 = sign_payload(org.private_key_b64, canonical_payload)

    product = Product(
        product_id=product_id,
        name=data.name,
        batch_number=data.batch_number,
        category=data.category,
        manufacturer_id=org.id,
        manufacturing_date=data.manufacturing_date,
        expiry_date=data.expiry_date,
        description=data.description,
        status="REGISTERED",
        current_custodian_id=org.id,
    )
    db.add(product)
    db.flush()

    sig_record = ProductSignature(
        product_id=product_id,
        canonical_payload=canonical_payload,
        signature_b64=signature_b64,
        public_key_id=org.key_id or "KEY-UNKNOWN",
        algorithm="Ed25519",
    )
    db.add(sig_record)

    now = datetime.now(timezone.utc)
    event_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    event_hash = compute_event_hash(
        event_id=event_id,
        product_id=product_id,
        actor_org_code=org.org_code,
        event_type="PRODUCT_REGISTERED",
        timestamp_iso=now.isoformat(),
        previous_event_hash="GENESIS",
        notes=f"Registered batch {data.batch_number} and signed with {org.key_id}",
    )
    genesis_event = CustodyEvent(
        event_id=event_id,
        product_id=product_id,
        actor_org_id=org.id,
        from_org_id=None,
        to_org_id=org.id,
        event_type="PRODUCT_REGISTERED",
        location=org.location,
        timestamp=now,
        previous_event_hash="GENESIS",
        event_hash=event_hash,
        signature_b64=signature_b64,
        notes=f"Registered batch {data.batch_number} and signed with {org.key_id}",
    )
    db.add(genesis_event)
    log_audit_event(
        db=db,
        action="PRODUCT_REGISTERED",
        resource_type="PRODUCT",
        resource_id=product_id,
        outcome="SUCCESS",
        details=f"Registered {data.name} (batch {data.batch_number}) signed by {org.key_id}",
        user=user,
    )
    db.commit()
    db.refresh(product)
    return product


def get_product_qr(db: Session, product_id: str) -> QRCodeResponse:
    product = db.query(Product).filter(Product.product_id == product_id).first()
    if not product or not product.signature:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{product_id}' not found.",
        )

    qr_obj = {
        "product_id": product.product_id,
        "name": product.name,
        "batch_number": product.batch_number,
        "category": product.category,
        "manufacturer_id": product.manufacturer.org_code,
        "manufacturing_date": product.manufacturing_date,
        "expiry_date": product.expiry_date,
        "public_key_id": product.signature.public_key_id,
        "signature": product.signature.signature_b64,
    }
    qr_payload_json = json.dumps(qr_obj, separators=(",", ":"))
    qr_image_base64 = generate_qr_code_base64(qr_payload_json)
    return QRCodeResponse(
        product_id=product.product_id,
        qr_image_base64=qr_image_base64,
        qr_payload_json=qr_payload_json,
        public_key_id=product.signature.public_key_id,
        signature_b64=product.signature.signature_b64,
    )


def _alert_to_response(a: SecurityAlert) -> AlertResponse:
    return AlertResponse(
        id=a.id,
        alert_id=a.alert_id,
        product_id=a.product_id,
        threat_category=a.threat_category,
        severity=a.severity,
        timestamp=a.timestamp,
        reason=a.reason,
        recommended_action=a.recommended_action,
        status=a.status,
        metadata_json=a.metadata_json,
        resolution_note=a.resolution_note,
        resolved_at=a.resolved_at,
    )


def build_product_scans_responses(db: Session, product_id: str) -> List[ScanResponse]:
    scans = (
        db.query(ProductScan)
        .filter(ProductScan.product_id == product_id)
        .order_by(ProductScan.timestamp.desc())
        .limit(25)
        .all()
    )
    return [
        ScanResponse(
            scan_id=s.scan_id,
            product_id=s.product_id,
            location=s.location,
            latitude=s.latitude,
            longitude=s.longitude,
            timestamp=s.timestamp,
            verification_result=s.verification_result,
            details=s.details,
            alerts_triggered=[],
        )
        for s in scans
    ]


def build_product_alerts_responses(db: Session, product_id: str) -> List[AlertResponse]:
    alerts = (
        db.query(SecurityAlert)
        .filter(SecurityAlert.product_id == product_id)
        .order_by(SecurityAlert.timestamp.desc())
        .limit(25)
        .all()
    )
    return [_alert_to_response(a) for a in alerts]


def verify_product(
    db: Session,
    req: ProductVerifyRequest,
    current_user: Optional[User] = None,
) -> ProductVerifyResponse:
    """Verify product identity, Ed25519 signature, custody consistency, and scan anomalies."""
    parsed_qr: Optional[Dict[str, Any]] = None
    product_id = (req.product_id or "").strip().upper()

    if req.qr_payload:
        try:
            parsed_qr = json.loads(req.qr_payload)
            if not product_id and isinstance(parsed_qr, dict):
                product_id = str(parsed_qr.get("product_id", "")).strip().upper()
        except json.JSONDecodeError:
            # Treat raw string as product_id if not JSON
            if not product_id:
                product_id = req.qr_payload.strip().upper()

    if not product_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A product_id or valid qr_payload is required for verification.",
        )

    scan_time = req.simulated_timestamp or datetime.now(timezone.utc)
    product = db.query(Product).filter(Product.product_id == product_id).first()

    # Case 1: Unknown product
    if not product or not product.signature:
        alert = create_security_alert(
            db=db,
            product_id=product_id,
            threat_category="UNKNOWN_PRODUCT",
            severity="HIGH",
            reason=f"Verification attempted for unregistered product ID '{product_id}' at '{req.location}'.",
            recommended_action="Block item from sale/intake and escalate to counterfeit investigation team.",
            metadata={"location": req.location},
        )
        scan = ProductScan(
            scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
            product_id=product_id,
            scanned_by_user_id=current_user.id if current_user else None,
            scanner_org_id=current_user.organisation_id if current_user else None,
            location=req.location,
            latitude=req.latitude,
            longitude=req.longitude,
            timestamp=scan_time,
            verification_result="INVALID",
            details="Unknown or unregistered product identifier.",
        )
        db.add(scan)
        db.commit()
        return ProductVerifyResponse(
            status="INVALID",
            signature_valid=False,
            identity_valid=False,
            custody_consistent=False,
            product_exists=False,
            manufacturer_authorised=False,
            message=f"UNKNOWN PRODUCT: '{product_id}' is not registered in ProofChain.",
            product=None,
            custody_history=[],
            alerts_triggered=[_alert_to_response(alert)],
            scan_id=scan.scan_id,
        )

    # Reconstruct canonical payload from DB or supplied QR/tampered fields
    manufacturer = product.manufacturer
    signing_key = (
        db.query(SigningKey)
        .filter(SigningKey.key_id == product.signature.public_key_id)
        .first()
    )
    key_revoked = bool(signing_key and signing_key.status == "REVOKED")
    verify_pub_key = (
        signing_key.public_key_b64
        if signing_key
        else (manufacturer.public_key_b64 if manufacturer else None)
    )
    manufacturer_authorised = bool(
        manufacturer and manufacturer.is_authorised and verify_pub_key and not key_revoked
    )

    if parsed_qr and isinstance(parsed_qr, dict):
        candidate_payload = build_product_canonical_payload(
            product_id=str(parsed_qr.get("product_id", product.product_id)),
            name=str(parsed_qr.get("name", product.name)),
            batch_number=str(parsed_qr.get("batch_number", product.batch_number)),
            category=str(parsed_qr.get("category", product.category)),
            manufacturer_org_code=str(parsed_qr.get("manufacturer_id", manufacturer.org_code)),
            manufacturing_date=str(parsed_qr.get("manufacturing_date", product.manufacturing_date)),
            expiry_date=str(parsed_qr.get("expiry_date", product.expiry_date)),
        )
        candidate_sig = str(parsed_qr.get("signature", product.signature.signature_b64))
    else:
        fields = {
            "product_id": product.product_id,
            "name": product.name,
            "batch_number": product.batch_number,
            "category": product.category,
            "manufacturer_id": manufacturer.org_code,
            "manufacturing_date": product.manufacturing_date,
            "expiry_date": product.expiry_date,
        }
        if req.tampered_fields:
            fields.update(req.tampered_fields)
        candidate_payload = build_product_canonical_payload(
            product_id=str(fields["product_id"]),
            name=str(fields["name"]),
            batch_number=str(fields["batch_number"]),
            category=str(fields["category"]),
            manufacturer_org_code=str(fields["manufacturer_id"]),
            manufacturing_date=str(fields["manufacturing_date"]),
            expiry_date=str(fields["expiry_date"]),
        )
        candidate_sig = product.signature.signature_b64

    signature_valid = False
    if manufacturer_authorised and verify_pub_key:
        signature_valid = verify_signature(
            verify_pub_key,
            candidate_payload,
            candidate_sig,
        )

    # Also verify stored canonical payload matches reconstructed canonical payload
    identity_valid = signature_valid and (candidate_payload == product.signature.canonical_payload)

    alerts_triggered: List[SecurityAlert] = []

    if not signature_valid or not identity_valid:
        alert = create_security_alert(
            db=db,
            product_id=product.product_id,
            threat_category="SIGNATURE_TAMPERING",
            severity="CRITICAL",
            reason=(
                f"Cryptographic signature verification failed for {product.product_id} at '{req.location}'. "
                "QR payload or product metadata was modified."
            ),
            recommended_action="Reject product immediately. Preserve QR payload for forensic audit.",
            metadata={"location": req.location, "candidate_payload": candidate_payload},
        )
        alerts_triggered.append(alert)
        scan = ProductScan(
            scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
            product_id=product.product_id,
            scanned_by_user_id=current_user.id if current_user else None,
            scanner_org_id=current_user.organisation_id if current_user else None,
            location=req.location,
            latitude=req.latitude,
            longitude=req.longitude,
            timestamp=scan_time,
            verification_result="INVALID",
            details="INVALID SIGNATURE: Digital signature verification failed.",
        )
        db.add(scan)
        db.commit()
        return ProductVerifyResponse(
            status="INVALID",
            signature_valid=False,
            identity_valid=False,
            custody_consistent=True,
            product_exists=True,
            manufacturer_authorised=manufacturer_authorised,
            message="INVALID SIGNATURE: Product data does not match the manufacturer's Ed25519 signature.",
            product=build_product_response(product),
            custody_history=build_custody_event_responses(db, product.product_id),
            alerts_triggered=[_alert_to_response(a) for a in alerts_triggered],
            scan_id=scan.scan_id,
        )

    # Check custody hash-chain consistency
    events = (
        db.query(CustodyEvent)
        .filter(CustodyEvent.product_id == product.product_id)
        .order_by(CustodyEvent.timestamp.asc(), CustodyEvent.id.asc())
        .all()
    )
    custody_consistent = len(events) > 0
    for i in range(1, len(events)):
        if events[i].previous_event_hash != events[i - 1].event_hash:
            custody_consistent = False
            break

    # Check behavioural scan anomalies
    scan_anomalies = evaluate_scan_anomalies(
        db=db,
        product_id=product.product_id,
        location=req.location,
        latitude=req.latitude,
        longitude=req.longitude,
        scan_time=scan_time,
    )
    alerts_triggered.extend(scan_anomalies)

    # Also check if there are already unresolved HIGH/CRITICAL alerts for this product
    existing_open_alerts = (
        db.query(SecurityAlert)
        .filter(
            SecurityAlert.product_id == product.product_id,
            SecurityAlert.status.in_(["OPEN", "INVESTIGATING"]),
        )
        .count()
    )

    if alerts_triggered or not custody_consistent or product.status == "FLAGGED":
        final_status = "SUSPICIOUS"
        msg = (
            "SUSPICIOUS: Cryptographic identity is valid, but behavioural anomalies or "
            "open security alerts were detected. Inspect custody history before accepting."
        )
    elif existing_open_alerts > 0:
        final_status = "SUSPICIOUS"
        msg = (
            f"SUSPICIOUS: Cryptographic identity is valid, but {existing_open_alerts} open "
            "security alert(s) exist for this product."
        )
    else:
        final_status = "VERIFIED"
        msg = (
            "VERIFIED: Ed25519 manufacturer signature is valid, custody chain is hash-consistent, "
            "and no behavioural anomalies were detected."
        )

    scan = ProductScan(
        scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
        product_id=product.product_id,
        scanned_by_user_id=current_user.id if current_user else None,
        scanner_org_id=current_user.organisation_id if current_user else None,
        location=req.location,
        latitude=req.latitude,
        longitude=req.longitude,
        timestamp=scan_time,
        verification_result=final_status,
        details=msg,
    )
    db.add(scan)
    db.commit()

    return ProductVerifyResponse(
        status=final_status,
        signature_valid=True,
        identity_valid=True,
        custody_consistent=custody_consistent,
        product_exists=True,
        manufacturer_authorised=manufacturer_authorised,
        message=msg,
        product=build_product_response(product),
        custody_history=build_custody_event_responses(db, product.product_id),
        alerts_triggered=[_alert_to_response(a) for a in alerts_triggered],
        scan_id=scan.scan_id,
    )
