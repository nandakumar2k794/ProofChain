import json
import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models import ProductScan, SecurityAlert


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def create_security_alert(
    db: Session,
    product_id: str,
    threat_category: str,
    severity: str,
    reason: str,
    recommended_action: str,
    metadata: Optional[Dict[str, Any]] = None,
    commit: bool = False,
) -> SecurityAlert:
    alert = SecurityAlert(
        alert_id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
        product_id=product_id,
        threat_category=threat_category,
        severity=severity,
        timestamp=datetime.now(timezone.utc),
        reason=reason,
        recommended_action=recommended_action,
        status="OPEN",
        metadata_json=json.dumps(metadata) if metadata else None,
    )
    db.add(alert)
    if commit:
        db.commit()
        db.refresh(alert)
    else:
        db.flush()
    return alert


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def evaluate_scan_anomalies(
    db: Session,
    product_id: str,
    location: str,
    latitude: Optional[float],
    longitude: Optional[float],
    scan_time: datetime,
) -> List[SecurityAlert]:
    """Run rule-based anomaly detection on a product scan."""
    triggered: List[SecurityAlert] = []
    scan_time_utc = _ensure_utc(scan_time)

    recent_scans = (
        db.query(ProductScan)
        .filter(ProductScan.product_id == product_id)
        .order_by(ProductScan.timestamp.desc())
        .limit(5)
        .all()
    )

    if not recent_scans:
        return triggered

    last_scan = recent_scans[0]
    last_time_utc = _ensure_utc(last_scan.timestamp)
    delta_seconds = abs((scan_time_utc - last_time_utc).total_seconds())

    # Rule B: Geographical inconsistency (impossible travel)
    geo_flagged = False
    if (
        latitude is not None
        and longitude is not None
        and last_scan.latitude is not None
        and last_scan.longitude is not None
    ):
        dist_km = haversine_km(last_scan.latitude, last_scan.longitude, latitude, longitude)
        hours = max(delta_seconds / 3600.0, 1.0 / 3600.0)
        speed_kmh = dist_km / hours

        if dist_km > 50.0 and speed_kmh > settings.IMPOSSIBLE_TRAVEL_SPEED_KMH:
            geo_flagged = True
            alert = create_security_alert(
                db=db,
                product_id=product_id,
                threat_category="GEOGRAPHICAL_INCONSISTENCY",
                severity="CRITICAL",
                reason=(
                    f"Impossible travel detected: scanned at '{location}' ({latitude:.2f}, {longitude:.2f}) "
                    f"only {int(delta_seconds)}s after scan at '{last_scan.location}' "
                    f"({last_scan.latitude:.2f}, {last_scan.longitude:.2f}) — {dist_km:.0f} km apart "
                    f"({speed_kmh:.0f} km/h)."
                ),
                recommended_action=(
                    "Quarantine batch immediately, inspect physical packaging seals, and audit QR cloning."
                ),
                metadata={
                    "previous_location": last_scan.location,
                    "current_location": location,
                    "distance_km": round(dist_km, 2),
                    "delta_seconds": round(delta_seconds, 2),
                    "implied_speed_kmh": round(speed_kmh, 2),
                },
            )
            triggered.append(alert)

    # Rule A: Duplicate scan within short time window
    if not geo_flagged and delta_seconds <= settings.DUPLICATE_SCAN_WINDOW_SECONDS:
        alert = create_security_alert(
            db=db,
            product_id=product_id,
            threat_category="DUPLICATE_SCAN",
            severity="HIGH" if last_scan.location != location else "MEDIUM",
            reason=(
                f"Rapid duplicate scan detected for {product_id}: scanned at '{location}' "
                f"{int(delta_seconds)}s after previous scan at '{last_scan.location}'."
            ),
            recommended_action=(
                "Verify whether multiple handlers scanned the same unit or if a QR label was duplicated."
            ),
            metadata={
                "previous_location": last_scan.location,
                "current_location": location,
                "delta_seconds": round(delta_seconds, 2),
            },
        )
        triggered.append(alert)

    return triggered
