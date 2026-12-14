from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Organisation(Base):
    __tablename__ = "organisations"

    id = Column(Integer, primary_key=True, index=True)
    org_code = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    role = Column(String(32), nullable=False, index=True)
    location = Column(String(200), nullable=False, default="Global")
    public_key_b64 = Column(Text, nullable=True)
    private_key_b64 = Column(Text, nullable=True)  # Backend-only; never serialized to API responses
    key_id = Column(String(64), nullable=True, index=True)
    is_authorised = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    users = relationship("User", back_populates="organisation")
    signing_keys = relationship("SigningKey", back_populates="organisation")


class SigningKey(Base):
    __tablename__ = "signing_keys"

    id = Column(Integer, primary_key=True, index=True)
    key_id = Column(String(64), unique=True, nullable=False, index=True)
    organisation_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    algorithm = Column(String(32), nullable=False, default="Ed25519")
    public_key_b64 = Column(Text, nullable=False)
    private_key_b64 = Column(Text, nullable=False)  # Backend-only; never serialized
    status = Column(String(32), nullable=False, default="ACTIVE", index=True)  # ACTIVE, ROTATED, REVOKED
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    revocation_reason = Column(Text, nullable=True)

    organisation = relationship("Organisation", back_populates="signing_keys")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(200), nullable=False)
    role = Column(String(32), nullable=False, index=True)
    organisation_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    organisation = relationship("Organisation", back_populates="users")


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    batch_number = Column(String(100), nullable=False, index=True)
    category = Column(String(100), nullable=False)
    manufacturer_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    manufacturing_date = Column(String(32), nullable=False)
    expiry_date = Column(String(32), nullable=False)
    description = Column(Text, nullable=False, default="")
    status = Column(String(32), nullable=False, default="REGISTERED", index=True)
    current_custodian_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    manufacturer = relationship("Organisation", foreign_keys=[manufacturer_id])
    current_custodian = relationship("Organisation", foreign_keys=[current_custodian_id])
    signature = relationship("ProductSignature", back_populates="product", uselist=False, cascade="all, delete-orphan")


class ProductSignature(Base):
    __tablename__ = "product_signatures"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(String(64), ForeignKey("products.product_id"), unique=True, nullable=False, index=True)
    canonical_payload = Column(Text, nullable=False)
    signature_b64 = Column(Text, nullable=False)
    public_key_id = Column(String(64), nullable=False, index=True)
    algorithm = Column(String(32), nullable=False, default="Ed25519")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    product = relationship("Product", back_populates="signature")


class CustodyTransfer(Base):
    __tablename__ = "custody_transfers"

    id = Column(Integer, primary_key=True, index=True)
    transfer_id = Column(String(64), unique=True, nullable=False, index=True)
    event_id = Column(String(64), unique=True, nullable=False, index=True)
    product_id = Column(String(64), ForeignKey("products.product_id"), nullable=False, index=True)
    sender_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    recipient_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    event_type = Column(String(64), nullable=False, default="CUSTODY_TRANSFER")
    status = Column(String(32), nullable=False, default="PENDING", index=True)
    signature_b64 = Column(Text, nullable=False)
    previous_event_hash = Column(String(64), nullable=False)
    notes = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    product = relationship("Product", foreign_keys=[product_id])
    sender_org = relationship("Organisation", foreign_keys=[sender_org_id])
    recipient_org = relationship("Organisation", foreign_keys=[recipient_org_id])


class CustodyEvent(Base):
    __tablename__ = "custody_events"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(String(64), unique=True, nullable=False, index=True)
    product_id = Column(String(64), ForeignKey("products.product_id"), nullable=False, index=True)
    actor_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=False, index=True)
    from_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=True)
    to_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=True)
    event_type = Column(String(64), nullable=False, index=True)
    location = Column(String(200), nullable=False, default="Facility")
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    previous_event_hash = Column(String(64), nullable=False)
    event_hash = Column(String(64), nullable=False, index=True)
    signature_b64 = Column(Text, nullable=False)
    notes = Column(Text, nullable=False, default="")

    actor_org = relationship("Organisation", foreign_keys=[actor_org_id])
    from_org = relationship("Organisation", foreign_keys=[from_org_id])
    to_org = relationship("Organisation", foreign_keys=[to_org_id])


class ProductScan(Base):
    __tablename__ = "product_scans"

    id = Column(Integer, primary_key=True, index=True)
    scan_id = Column(String(64), unique=True, nullable=False, index=True)
    product_id = Column(String(64), nullable=False, index=True)
    scanned_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    scanner_org_id = Column(Integer, ForeignKey("organisations.id"), nullable=True)
    location = Column(String(200), nullable=False, default="Unknown")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    verification_result = Column(String(32), nullable=False, index=True)
    details = Column(Text, nullable=False, default="")

    scanner_org = relationship("Organisation", foreign_keys=[scanner_org_id])


class SecurityAlert(Base):
    __tablename__ = "security_alerts"

    id = Column(Integer, primary_key=True, index=True)
    alert_id = Column(String(64), unique=True, nullable=False, index=True)
    product_id = Column(String(64), nullable=False, index=True)
    threat_category = Column(String(64), nullable=False, index=True)
    severity = Column(String(32), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    reason = Column(Text, nullable=False)
    recommended_action = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="OPEN", index=True)
    metadata_json = Column(Text, nullable=True)
    resolution_note = Column(Text, nullable=True)
    resolved_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    audit_id = Column(String(64), unique=True, nullable=False, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    actor_email = Column(String(255), nullable=False, default="system")
    actor_role = Column(String(32), nullable=False, default="SYSTEM")
    action = Column(String(100), nullable=False, index=True)
    resource_type = Column(String(64), nullable=False)
    resource_id = Column(String(64), nullable=False, index=True)
    outcome = Column(String(32), nullable=False, index=True)  # SUCCESS, BLOCKED, ERROR
    details = Column(Text, nullable=False, default="")
    timestamp = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)


class SimulatorResult(Base):
    __tablename__ = "simulator_results"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(String(64), unique=True, nullable=False, index=True)
    test_key = Column(String(64), nullable=False, index=True)
    attack_name = Column(String(200), nullable=False)
    expected_outcome = Column(String(100), nullable=False)
    actual_outcome = Column(String(100), nullable=False)
    passed = Column(Boolean, nullable=False)
    execution_time_ms = Column(Float, nullable=False)
    details = Column(Text, nullable=False, default="")
    target_product = Column(String(64), nullable=True)
    related_organisation = Column(String(200), nullable=True)
    http_status = Column(Integer, nullable=True)
    security_event_id = Column(String(64), nullable=True)
    attack_request_json = Column(Text, nullable=True)
    validation_steps_json = Column(Text, nullable=True)
    stages_json = Column(Text, nullable=True)
    security_mechanism = Column(String(120), nullable=True)
    actual_response_json = Column(Text, nullable=True)
    legitimate_comparison_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
