import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog, Product, ProductScan, SecurityAlert, User
from app.schemas import (
    AlertResolveRequest,
    AlertResponse,
    AuditLogResponse,
    ScanCreateRequest,
    ScanResponse,
)
from app.security.auth import get_current_user, require_roles
from app.services.anomaly_service import evaluate_scan_anomalies
from app.services.audit_service import log_audit_event

router = APIRouter(prefix="/api", tags=["Security & Scans"])


def _alert_resp(a: SecurityAlert) -> AlertResponse:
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


@router.get("/security/alerts", response_model=List[AlertResponse])
def list_alerts(
    severity: Optional[str] = None,
    threat_category: Optional[str] = None,
    product_id: Optional[str] = None,
    alert_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = db.query(SecurityAlert)
    if severity:
        query = query.filter(SecurityAlert.severity == severity.upper())
    if threat_category:
        query = query.filter(SecurityAlert.threat_category == threat_category.upper())
    if product_id:
        query = query.filter(SecurityAlert.product_id.ilike(f"%{product_id.strip()}%"))
    if alert_status:
        query = query.filter(SecurityAlert.status == alert_status.upper())
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(SecurityAlert.timestamp >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            query = query.filter(SecurityAlert.timestamp <= dt_to)
        except ValueError:
            pass

    alerts = query.order_by(SecurityAlert.timestamp.desc()).all()
    return [_alert_resp(a) for a in alerts]


@router.post("/security/alerts/{alert_id}/resolve", response_model=AlertResponse)
def update_alert_status(
    alert_id: str,
    req: AlertResolveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    alert = db.query(SecurityAlert).filter(SecurityAlert.alert_id == alert_id).first()
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Security alert '{alert_id}' not found.",
        )
    alert.status = req.status
    if req.resolution_note is not None:
        alert.resolution_note = req.resolution_note.strip()
    if req.status == "RESOLVED":
        alert.resolved_by_user_id = current_user.id
        alert.resolved_at = datetime.now(timezone.utc)
    else:
        alert.resolved_at = None
    log_audit_event(
        db=db,
        action="ALERT_STATUS_UPDATED",
        resource_type="SECURITY_ALERT",
        resource_id=alert.alert_id,
        outcome="SUCCESS",
        details=f"Status set to {req.status}" + (f": {alert.resolution_note}" if alert.resolution_note else ""),
        user=current_user,
    )
    db.commit()
    db.refresh(alert)
    return _alert_resp(alert)


@router.get("/security/audit-logs", response_model=List[AuditLogResponse])
def list_audit_logs(
    limit: int = 50,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.query(AuditLog)
        .order_by(AuditLog.timestamp.desc())
        .limit(min(limit, 200))
        .all()
    )


@router.post("/scans", response_model=ScanResponse, status_code=status.HTTP_201_CREATED)
def record_scan(
    req: ScanCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pid = req.product_id.strip().upper()
    product = db.query(Product).filter(Product.product_id == pid).first()
    scan_time = req.simulated_timestamp or datetime.now(timezone.utc)

    if not product:
        scan = ProductScan(
            scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
            product_id=pid,
            scanned_by_user_id=current_user.id,
            scanner_org_id=current_user.organisation_id,
            location=req.location,
            latitude=req.latitude,
            longitude=req.longitude,
            timestamp=scan_time,
            verification_result="INVALID",
            details=f"Unknown product '{pid}' scanned at {req.location}.",
        )
        db.add(scan)
        db.commit()
        return ScanResponse(
            scan_id=scan.scan_id,
            product_id=scan.product_id,
            location=scan.location,
            latitude=scan.latitude,
            longitude=scan.longitude,
            timestamp=scan.timestamp,
            verification_result=scan.verification_result,
            details=scan.details,
            alerts_triggered=[],
        )

    alerts = evaluate_scan_anomalies(
        db=db,
        product_id=pid,
        location=req.location,
        latitude=req.latitude,
        longitude=req.longitude,
        scan_time=scan_time,
    )
    result = "SUSPICIOUS" if alerts else "VERIFIED"
    details = (
        f"Suspicious scan activity detected ({len(alerts)} alert(s))."
        if alerts
        else "Scan recorded with no anomalies."
    )
    scan = ProductScan(
        scan_id=f"SCN-{uuid.uuid4().hex[:8].upper()}",
        product_id=pid,
        scanned_by_user_id=current_user.id,
        scanner_org_id=current_user.organisation_id,
        location=req.location,
        latitude=req.latitude,
        longitude=req.longitude,
        timestamp=scan_time,
        verification_result=result,
        details=details,
    )
    db.add(scan)
    db.commit()
    return ScanResponse(
        scan_id=scan.scan_id,
        product_id=scan.product_id,
        location=scan.location,
        latitude=scan.latitude,
        longitude=scan.longitude,
        timestamp=scan.timestamp,
        verification_result=scan.verification_result,
        details=scan.details,
        alerts_triggered=[_alert_resp(a) for a in alerts],
    )
