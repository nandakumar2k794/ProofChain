from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class OrganisationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    org_code: str
    name: str
    role: str
    location: str
    key_id: Optional[str] = None
    public_key_b64: Optional[str] = None
    is_authorised: bool
    created_at: datetime


class OrganisationCreate(BaseModel):
    org_code: str = Field(..., min_length=3, max_length=64)
    name: str = Field(..., min_length=2, max_length=200)
    role: str = Field(..., pattern="^(MANUFACTURER|DISTRIBUTOR|TRANSPORTER|RETAILER|ADMIN)$")
    location: str = Field(..., min_length=2, max_length=200)


class SigningKeyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    key_id: str
    organisation_id: int
    organisation_name: str
    organisation_code: str
    organisation_role: str
    algorithm: str
    public_key_b64: str
    status: str
    created_at: datetime
    revoked_at: Optional[datetime] = None
    revocation_reason: Optional[str] = None


class KeyRevokeRequest(BaseModel):
    reason: str = Field(default="Compromised or rotated by security administrator", min_length=3)


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    organisation_id: int
    organisation_name: str
    organisation_code: str
    organisation_location: str
    is_active: bool


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class ProductCreate(BaseModel):
    product_id: Optional[str] = Field(default=None, max_length=64)
    name: str = Field(..., min_length=2, max_length=200)
    batch_number: str = Field(..., min_length=2, max_length=100)
    category: str = Field(..., min_length=2, max_length=100)
    manufacturing_date: str = Field(..., min_length=4, max_length=32)
    expiry_date: str = Field(..., min_length=4, max_length=32)
    description: str = ""


class ProductResponse(BaseModel):
    id: int
    product_id: str
    name: str
    batch_number: str
    category: str
    manufacturer_id: int
    manufacturer_name: str
    manufacturer_code: str
    manufacturing_date: str
    expiry_date: str
    description: str
    status: str
    current_custodian_id: int
    current_custodian_name: str
    current_custodian_role: str
    public_key_id: Optional[str] = None
    signature_b64: Optional[str] = None
    created_at: datetime


class CustodyEventResponse(BaseModel):
    id: int
    event_id: str
    product_id: str
    actor_org_name: str
    actor_org_role: str
    from_org_name: Optional[str] = None
    to_org_name: Optional[str] = None
    event_type: str
    location: str
    timestamp: datetime
    previous_event_hash: str
    event_hash: str
    signature_b64: str
    notes: str


class AlertResponse(BaseModel):
    id: int
    alert_id: str
    product_id: str
    threat_category: str
    severity: str
    timestamp: datetime
    reason: str
    recommended_action: str
    status: str
    metadata_json: Optional[str] = None
    resolution_note: Optional[str] = None
    resolved_at: Optional[datetime] = None


class ScanCreateRequest(BaseModel):
    product_id: str
    location: str = "Verification Point"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    simulated_timestamp: Optional[datetime] = None


class ScanResponse(BaseModel):
    scan_id: str
    product_id: str
    location: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timestamp: datetime
    verification_result: str
    details: str
    alerts_triggered: List[AlertResponse] = []


class ProductDetailResponse(ProductResponse):
    canonical_payload: Optional[str] = None
    custody_history: List[CustodyEventResponse] = []
    scan_history: List[ScanResponse] = []
    alerts: List[AlertResponse] = []


class QRCodeResponse(BaseModel):
    product_id: str
    qr_image_base64: str
    qr_payload_json: str
    public_key_id: str
    signature_b64: str


class ProductVerifyRequest(BaseModel):
    product_id: Optional[str] = None
    qr_payload: Optional[str] = None
    tampered_fields: Optional[Dict[str, Any]] = None
    location: str = "Retailer Verification Terminal"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    simulated_timestamp: Optional[datetime] = None


class ProductVerifyResponse(BaseModel):
    status: str  # VERIFIED, SUSPICIOUS, INVALID
    signature_valid: bool
    identity_valid: bool
    custody_consistent: bool
    product_exists: bool
    manufacturer_authorised: bool
    message: str
    product: Optional[ProductResponse] = None
    custody_history: List[CustodyEventResponse] = []
    alerts_triggered: List[AlertResponse] = []
    scan_id: Optional[str] = None


class TransferCreateRequest(BaseModel):
    product_id: str
    recipient_org_id: int
    event_id: Optional[str] = None
    event_type: str = "CUSTODY_TRANSFER"
    notes: str = ""


class TransferActionRequest(BaseModel):
    location: Optional[str] = None
    notes: str = ""


class TransferResponse(BaseModel):
    id: int
    transfer_id: str
    event_id: str
    product_id: str
    product_name: str
    sender_org_id: int
    sender_org_name: str
    sender_org_role: str
    recipient_org_id: int
    recipient_org_name: str
    recipient_org_role: str
    event_type: str
    status: str
    signature_b64: str
    previous_event_hash: str
    notes: str
    created_at: datetime
    resolved_at: Optional[datetime] = None


class AlertResolveRequest(BaseModel):
    status: str = Field(..., pattern="^(OPEN|INVESTIGATING|RESOLVED)$")
    resolution_note: Optional[str] = None


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    audit_id: str
    actor_email: str
    actor_role: str
    action: str
    resource_type: str
    resource_id: str
    outcome: str
    details: str
    timestamp: datetime


class TamperSignatureSimRequest(BaseModel):
    product_id: Optional[str] = None
    batch_number: str = "FORGED-BATCH-999"
    expiry_date: str = "2099-12-31"


class UnauthorisedTransferSimRequest(BaseModel):
    product_id: Optional[str] = None
    impostor_org_id: Optional[int] = None
    recipient_org_id: Optional[int] = None


class ReplayTransferSimRequest(BaseModel):
    transfer_id: Optional[str] = None


class DuplicateScanSimRequest(BaseModel):
    product_id: Optional[str] = None
    location_1: str = "Mumbai Bhiwandi Hub, Maharashtra"
    lat_1: float = 19.0760
    lon_1: float = 72.8777
    location_2: str = "New Delhi Terminal, Delhi"
    lat_2: float = 28.6139
    lon_2: float = 77.2090
    seconds_apart: int = 25


class UnknownProductSimRequest(BaseModel):
    product_id: Optional[str] = None


class SimulatorResultResponse(BaseModel):
    run_id: str
    test_key: str
    attack_name: str
    expected_outcome: str
    actual_outcome: str
    passed: bool
    execution_time_ms: float
    details: str
    target_product: Optional[str] = None
    related_organisation: Optional[str] = None
    http_status: Optional[int] = None
    security_event_id: Optional[str] = None
    attack_request_json: Optional[str] = None
    validation_steps_json: Optional[str] = None
    stages_json: Optional[str] = None
    security_mechanism: Optional[str] = None
    actual_response_json: Optional[str] = None
    legitimate_comparison_json: Optional[str] = None
    created_at: datetime


class DashboardStatsResponse(BaseModel):
    total_products: int
    verified_products: int
    pending_transfers: int
    completed_transfers: int
    open_alerts: int
    rejected_transactions: int
    registrations_over_time: List[Dict[str, Any]]
    transfers_by_org: List[Dict[str, Any]]
    alerts_by_category: List[Dict[str, Any]]


class DashboardActivityItem(BaseModel):
    id: str
    product_id: str
    event: str
    organisation: str
    timestamp: datetime
    status: str
