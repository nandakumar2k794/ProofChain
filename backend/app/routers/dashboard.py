from collections import Counter, defaultdict
from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustodyEvent, CustodyTransfer, Product, ProductScan, SecurityAlert, User
from app.schemas import DashboardActivityItem, DashboardStatsResponse
from app.security.auth import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    products = db.query(Product).all()
    transfers = db.query(CustodyTransfer).all()
    alerts = db.query(SecurityAlert).all()
    scans = db.query(ProductScan).all()

    total_products = len(products)
    flagged_pids = {a.product_id for a in alerts if a.status in ("OPEN", "INVESTIGATING")}
    verified_products = sum(1 for p in products if p.product_id not in flagged_pids and p.status != "FLAGGED")

    pending_transfers = sum(1 for t in transfers if t.status == "PENDING")
    completed_transfers = sum(1 for t in transfers if t.status == "ACCEPTED")
    open_alerts = sum(1 for a in alerts if a.status in ("OPEN", "INVESTIGATING"))
    rejected_transactions = sum(1 for t in transfers if t.status in ("REJECTED", "BLOCKED")) + sum(
        1 for s in scans if s.verification_result == "INVALID"
    )

    # Chart 1: Product registrations over time
    reg_by_date = defaultdict(int)
    for p in products:
        day = p.created_at.strftime("%Y-%m-%d")
        reg_by_date[day] += 1
    registrations_over_time = [
        {"date": d, "count": reg_by_date[d]} for d in sorted(reg_by_date.keys())
    ]

    # Chart 2: Custody transfers by organisation
    org_counts = Counter()
    for t in transfers:
        if t.sender_org:
            org_counts[t.sender_org.name] += 1
    transfers_by_org = [{"organisation": k, "transfers": v} for k, v in org_counts.items()]

    # Chart 3: Security alerts by threat category
    cat_counts = Counter(a.threat_category for a in alerts)
    alerts_by_category = [{"category": k, "count": v} for k, v in cat_counts.items()]

    return DashboardStatsResponse(
        total_products=total_products,
        verified_products=verified_products,
        pending_transfers=pending_transfers,
        completed_transfers=completed_transfers,
        open_alerts=open_alerts,
        rejected_transactions=rejected_transactions,
        registrations_over_time=registrations_over_time,
        transfers_by_org=transfers_by_org,
        alerts_by_category=alerts_by_category,
    )


@router.get("/activity", response_model=List[DashboardActivityItem])
def get_dashboard_activity(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    events = (
        db.query(CustodyEvent)
        .order_by(CustodyEvent.timestamp.desc())
        .limit(15)
        .all()
    )
    items: List[DashboardActivityItem] = []
    for ev in events:
        items.append(
            DashboardActivityItem(
                id=ev.event_id,
                product_id=ev.product_id,
                event=ev.event_type.replace("_", " ").title(),
                organisation=ev.actor_org.name if ev.actor_org else "Unknown",
                timestamp=ev.timestamp,
                status="VERIFIED",
            )
        )

    blocked = (
        db.query(CustodyTransfer)
        .filter(CustodyTransfer.status.in_(["BLOCKED", "REJECTED"]))
        .order_by(CustodyTransfer.created_at.desc())
        .limit(5)
        .all()
    )
    for b in blocked:
        items.append(
            DashboardActivityItem(
                id=b.transfer_id,
                product_id=b.product_id,
                event=f"Transfer {b.status.title()}",
                organisation=b.sender_org.name if b.sender_org else "Unknown",
                timestamp=b.created_at,
                status=b.status,
            )
        )

    items.sort(key=lambda x: x.timestamp, reverse=True)
    return items[:15]
