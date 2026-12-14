import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AuditLog, User


def log_audit_event(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: str,
    outcome: str = "SUCCESS",
    details: str = "",
    user: Optional[User] = None,
    commit: bool = False,
) -> AuditLog:
    entry = AuditLog(
        audit_id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
        actor_user_id=user.id if user else None,
        actor_email=user.email if user else "system",
        actor_role=user.role if user else "SYSTEM",
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome=outcome,
        details=details,
        timestamp=datetime.now(timezone.utc),
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    else:
        db.flush()
    return entry
