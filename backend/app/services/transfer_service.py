import json
import uuid
from datetime import datetime, timezone
from typing import Dict

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models import CustodyEvent, CustodyTransfer, Organisation, Product, User
from app.schemas import TransferActionRequest, TransferCreateRequest, TransferResponse
from app.security.crypto import compute_event_hash, sign_payload
from app.services.anomaly_service import create_security_alert

ALLOWED_TRANSITIONS: Dict[str, str] = {
    "MANUFACTURER": "DISTRIBUTOR",
    "DISTRIBUTOR": "TRANSPORTER",
    "TRANSPORTER": "RETAILER",
}


def build_transfer_response(t: CustodyTransfer) -> TransferResponse:
    return TransferResponse(
        id=t.id,
        transfer_id=t.transfer_id,
        event_id=t.event_id,
        product_id=t.product_id,
        product_name=t.product.name if t.product else "Unknown",
        sender_org_id=t.sender_org_id,
        sender_org_name=t.sender_org.name if t.sender_org else "Unknown",
        sender_org_role=t.sender_org.role if t.sender_org else "UNKNOWN",
        recipient_org_id=t.recipient_org_id,
        recipient_org_name=t.recipient_org.name if t.recipient_org else "Unknown",
        recipient_org_role=t.recipient_org.role if t.recipient_org else "UNKNOWN",
        event_type=t.event_type,
        status=t.status,
        signature_b64=t.signature_b64,
        previous_event_hash=t.previous_event_hash,
        notes=t.notes,
        created_at=t.created_at,
        resolved_at=t.resolved_at,
    )


def _latest_event_hash(db: Session, product_id: str) -> str:
    last_event = (
        db.query(CustodyEvent)
        .filter(CustodyEvent.product_id == product_id)
        .order_by(CustodyEvent.timestamp.desc(), CustodyEvent.id.desc())
        .first()
    )
    return last_event.event_hash if last_event else "GENESIS"


def initiate_transfer(db: Session, user: User, req: TransferCreateRequest) -> CustodyTransfer:
    event_id = (req.event_id or "").strip() or f"EVT-{uuid.uuid4().hex[:10].upper()}"

    # Replay / duplicate event ID check
    existing_event = db.query(CustodyTransfer).filter(CustodyTransfer.event_id == event_id).first()
    if existing_event:
        create_security_alert(
            db=db,
            product_id=req.product_id,
            threat_category="REPLAY_ATTACK",
            severity="CRITICAL",
            reason=f"Duplicate event ID '{event_id}' submitted for product {req.product_id} (replay attack blocked).",
            recommended_action="Investigate API client credentials and audit recent transfer requests.",
            metadata={"event_id": event_id, "actor_user_id": user.id},
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"DUPLICATE EVENT REJECTED: Event ID '{event_id}' has already been processed.",
        )

    product = db.query(Product).filter(Product.product_id == req.product_id).first()
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{req.product_id}' not found.",
        )

    sender_org = db.query(Organisation).filter(Organisation.id == user.organisation_id).first()
    recipient_org = db.query(Organisation).filter(Organisation.id == req.recipient_org_id).first()
    if not sender_org or not recipient_org:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sender or recipient organisation not found.",
        )

    prev_hash = _latest_event_hash(db, product.product_id)

    # Check if sender is current custodian
    if product.current_custodian_id != sender_org.id:
        blocked = CustodyTransfer(
            transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
            event_id=event_id,
            product_id=product.product_id,
            sender_org_id=sender_org.id,
            recipient_org_id=recipient_org.id,
            event_type=req.event_type,
            status="BLOCKED",
            signature_b64="BLOCKED",
            previous_event_hash=prev_hash,
            notes=f"BLOCKED: {sender_org.name} is not current custodian.",
            resolved_at=datetime.now(timezone.utc),
        )
        db.add(blocked)
        create_security_alert(
            db=db,
            product_id=product.product_id,
            threat_category="UNAUTHORISED_TRANSFER",
            severity="HIGH",
            reason=(
                f"TRANSFER BLOCKED: '{sender_org.name}' attempted to transfer {product.product_id} "
                f"to '{recipient_org.name}', but current custodian is '{product.current_custodian.name}'."
            ),
            recommended_action="Verify physical custody of the batch and review user permissions.",
            metadata={"sender_org": sender_org.org_code, "current_custodian": product.current_custodian.org_code},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"TRANSFER BLOCKED: '{sender_org.name}' is not the current custodian of {product.product_id} "
                f"(current custodian: '{product.current_custodian.name}')."
            ),
        )

    # Check allowed state transition
    expected_next_role = ALLOWED_TRANSITIONS.get(sender_org.role)
    if expected_next_role != recipient_org.role:
        blocked = CustodyTransfer(
            transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
            event_id=event_id,
            product_id=product.product_id,
            sender_org_id=sender_org.id,
            recipient_org_id=recipient_org.id,
            event_type=req.event_type,
            status="BLOCKED",
            signature_b64="BLOCKED",
            previous_event_hash=prev_hash,
            notes=f"BLOCKED: Invalid transition {sender_org.role} -> {recipient_org.role}.",
            resolved_at=datetime.now(timezone.utc),
        )
        db.add(blocked)
        create_security_alert(
            db=db,
            product_id=product.product_id,
            threat_category="UNAUTHORISED_TRANSFER",
            severity="HIGH",
            reason=(
                f"INVALID TRANSITION BLOCKED: {sender_org.role} cannot transfer directly to {recipient_org.role} "
                f"(expected next role: {expected_next_role or 'NONE'})."
            ),
            recommended_action="Enforce standard supply-chain sequence: MANUFACTURER -> DISTRIBUTOR -> TRANSPORTER -> RETAILER.",
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Invalid custody transition: {sender_org.role} cannot transfer to {recipient_org.role}. "
                f"Expected recipient role: {expected_next_role or 'None (end of chain)'}."
            ),
        )

    # Prevent multiple simultaneous pending transfers for same product
    pending_exists = (
        db.query(CustodyTransfer)
        .filter(CustodyTransfer.product_id == product.product_id, CustodyTransfer.status == "PENDING")
        .first()
    )
    if pending_exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Product {product.product_id} already has a pending transfer ({pending_exists.transfer_id}).",
        )

    transfer_payload = json.dumps(
        {
            "event_id": event_id,
            "previous_event_hash": prev_hash,
            "product_id": product.product_id,
            "recipient": recipient_org.org_code,
            "sender": sender_org.org_code,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    sig_b64 = sign_payload(sender_org.private_key_b64, transfer_payload)

    transfer = CustodyTransfer(
        transfer_id=f"TRF-{uuid.uuid4().hex[:8].upper()}",
        event_id=event_id,
        product_id=product.product_id,
        sender_org_id=sender_org.id,
        recipient_org_id=recipient_org.id,
        event_type=req.event_type,
        status="PENDING",
        signature_b64=sig_b64,
        previous_event_hash=prev_hash,
        notes=req.notes or f"Initiated transfer from {sender_org.name} to {recipient_org.name}",
    )
    db.add(transfer)
    db.commit()
    db.refresh(transfer)
    return transfer


def accept_transfer(
    db: Session, user: User, transfer_id: str, req: TransferActionRequest
) -> CustodyTransfer:
    transfer = db.query(CustodyTransfer).filter(CustodyTransfer.transfer_id == transfer_id).first()
    if not transfer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transfer not found.")

    if transfer.status != "PENDING":
        create_security_alert(
            db=db,
            product_id=transfer.product_id,
            threat_category="REPLAY_ATTACK",
            severity="HIGH",
            reason=f"Attempted to re-accept already {transfer.status} transfer '{transfer_id}'.",
            recommended_action="Audit transfer endpoint logs for replay attempts.",
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Transfer '{transfer_id}' has already been processed (status: {transfer.status}).",
        )

    if user.organisation_id != transfer.recipient_org_id:
        create_security_alert(
            db=db,
            product_id=transfer.product_id,
            threat_category="UNAUTHORISED_TRANSFER",
            severity="HIGH",
            reason=f"Organisation ID {user.organisation_id} attempted to accept transfer '{transfer_id}' meant for {transfer.recipient_org.name}.",
            recommended_action="Restrict access and verify recipient credentials.",
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the designated recipient organisation can accept this transfer.",
        )

    product = db.query(Product).filter(Product.product_id == transfer.product_id).first()
    recipient_org = transfer.recipient_org
    now = datetime.now(timezone.utc)
    prev_hash = _latest_event_hash(db, product.product_id)

    event_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    event_type = f"CUSTODY_ACCEPTED_{recipient_org.role}"
    notes = req.notes or f"Custody accepted by {recipient_org.name} ({recipient_org.role})"
    location = req.location or recipient_org.location

    event_hash = compute_event_hash(
        event_id=event_id,
        product_id=product.product_id,
        actor_org_code=recipient_org.org_code,
        event_type=event_type,
        timestamp_iso=now.isoformat(),
        previous_event_hash=prev_hash,
        notes=notes,
    )
    sig_b64 = sign_payload(
        recipient_org.private_key_b64,
        json.dumps({"event_hash": event_hash, "transfer_id": transfer.transfer_id}, sort_keys=True),
    )

    custody_event = CustodyEvent(
        event_id=event_id,
        product_id=product.product_id,
        actor_org_id=recipient_org.id,
        from_org_id=transfer.sender_org_id,
        to_org_id=recipient_org.id,
        event_type=event_type,
        location=location,
        timestamp=now,
        previous_event_hash=prev_hash,
        event_hash=event_hash,
        signature_b64=sig_b64,
        notes=notes,
    )
    db.add(custody_event)

    transfer.status = "ACCEPTED"
    transfer.resolved_at = now
    product.current_custodian_id = recipient_org.id
    product.status = "DELIVERED" if recipient_org.role == "RETAILER" else "IN_TRANSIT"

    db.commit()
    db.refresh(transfer)
    return transfer


def reject_transfer(
    db: Session, user: User, transfer_id: str, req: TransferActionRequest
) -> CustodyTransfer:
    transfer = db.query(CustodyTransfer).filter(CustodyTransfer.transfer_id == transfer_id).first()
    if not transfer:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transfer not found.")

    if transfer.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Transfer '{transfer_id}' has already been processed (status: {transfer.status}).",
        )

    if user.organisation_id != transfer.recipient_org_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the designated recipient organisation can reject this transfer.",
        )

    now = datetime.now(timezone.utc)
    recipient_org = transfer.recipient_org
    prev_hash = _latest_event_hash(db, transfer.product_id)
    event_id = f"EVT-{uuid.uuid4().hex[:10].upper()}"
    notes = req.notes or f"Transfer rejected by {recipient_org.name}"
    event_hash = compute_event_hash(
        event_id=event_id,
        product_id=transfer.product_id,
        actor_org_code=recipient_org.org_code,
        event_type="TRANSFER_REJECTED",
        timestamp_iso=now.isoformat(),
        previous_event_hash=prev_hash,
        notes=notes,
    )
    sig_b64 = sign_payload(
        recipient_org.private_key_b64,
        json.dumps({"event_hash": event_hash, "transfer_id": transfer.transfer_id}, sort_keys=True),
    )

    db.add(
        CustodyEvent(
            event_id=event_id,
            product_id=transfer.product_id,
            actor_org_id=recipient_org.id,
            from_org_id=transfer.sender_org_id,
            to_org_id=recipient_org.id,
            event_type="TRANSFER_REJECTED",
            location=req.location or recipient_org.location,
            timestamp=now,
            previous_event_hash=prev_hash,
            event_hash=event_hash,
            signature_b64=sig_b64,
            notes=notes,
        )
    )
    transfer.status = "REJECTED"
    transfer.resolved_at = now

    create_security_alert(
        db=db,
        product_id=transfer.product_id,
        threat_category="TRANSFER_REJECTED",
        severity="MEDIUM",
        reason=f"Transfer {transfer.transfer_id} rejected by {recipient_org.name}: {notes}",
        recommended_action="Contact sender and inspect shipment manifest.",
    )
    db.commit()
    db.refresh(transfer)
    return transfer
