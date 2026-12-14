export type UserRole = 'MANUFACTURER' | 'DISTRIBUTOR' | 'TRANSPORTER' | 'RETAILER' | 'ADMIN';

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  organisation_id: number;
  organisation_name: string;
  organisation_code: string;
  organisation_location: string;
  is_active: boolean;
}

export interface Organisation {
  id: number;
  org_code: string;
  name: string;
  role: UserRole;
  location: string;
  key_id?: string | null;
  public_key_b64?: string | null;
  is_authorised: boolean;
  created_at: string;
}

export interface SigningKey {
  id: number;
  key_id: string;
  organisation_id: number;
  organisation_name: string;
  organisation_code: string;
  organisation_role: string;
  algorithm: string;
  public_key_b64: string;
  status: 'ACTIVE' | 'ROTATED' | 'REVOKED';
  created_at: string;
  revoked_at?: string | null;
  revocation_reason?: string | null;
}

export interface Product {
  id: number;
  product_id: string;
  name: string;
  batch_number: string;
  category: string;
  manufacturer_id: number;
  manufacturer_name: string;
  manufacturer_code: string;
  manufacturing_date: string;
  expiry_date: string;
  description: string;
  status: string;
  current_custodian_id: number;
  current_custodian_name: string;
  current_custodian_role: string;
  public_key_id?: string | null;
  signature_b64?: string | null;
  created_at: string;
}

export interface CustodyEvent {
  id: number;
  event_id: string;
  product_id: string;
  actor_org_name: string;
  actor_org_role: string;
  from_org_name?: string | null;
  to_org_name?: string | null;
  event_type: string;
  location: string;
  timestamp: string;
  previous_event_hash: string;
  event_hash: string;
  signature_b64: string;
  notes: string;
}

export interface SecurityAlert {
  id: number;
  alert_id: string;
  product_id: string;
  threat_category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  timestamp: string;
  reason: string;
  recommended_action: string;
  status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED';
  metadata_json?: string | null;
  resolution_note?: string | null;
  resolved_at?: string | null;
}

export interface ScanRecord {
  scan_id: string;
  product_id: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  timestamp: string;
  verification_result: string;
  details: string;
  alerts_triggered: SecurityAlert[];
}

export interface ProductDetail extends Product {
  canonical_payload?: string | null;
  custody_history: CustodyEvent[];
  scan_history: ScanRecord[];
  alerts: SecurityAlert[];
}

export interface QRCodeData {
  product_id: string;
  qr_image_base64: string;
  qr_payload_json: string;
  public_key_id: string;
  signature_b64: string;
}

export interface ProductVerifyResponse {
  status: 'VERIFIED' | 'SUSPICIOUS' | 'INVALID';
  signature_valid: boolean;
  identity_valid: boolean;
  custody_consistent: boolean;
  product_exists: boolean;
  manufacturer_authorised: boolean;
  message: string;
  product?: Product | null;
  custody_history: CustodyEvent[];
  alerts_triggered: SecurityAlert[];
  scan_id?: string | null;
}

export interface CustodyTransfer {
  id: number;
  transfer_id: string;
  event_id: string;
  product_id: string;
  product_name: string;
  sender_org_id: number;
  sender_org_name: string;
  sender_org_role: string;
  recipient_org_id: number;
  recipient_org_name: string;
  recipient_org_role: string;
  event_type: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'BLOCKED';
  signature_b64: string;
  previous_event_hash: string;
  notes: string;
  created_at: string;
  resolved_at?: string | null;
}

export interface AuditLog {
  id: number;
  audit_id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  resource_type: string;
  resource_id: string;
  outcome: string;
  details: string;
  timestamp: string;
}

export interface SimulatorStage {
  stage: string;
  status: 'passed' | 'rejected' | 'not_applicable';
  detail: string;
}

export interface SimulatorResult {
  run_id: string;
  test_key: string;
  attack_name: string;
  expected_outcome: string;
  actual_outcome: string;
  passed: boolean;
  execution_time_ms: number;
  details: string;
  target_product?: string | null;
  related_organisation?: string | null;
  http_status?: number | null;
  security_event_id?: string | null;
  attack_request_json?: string | null;
  validation_steps_json?: string | null;
  stages_json?: string | null;
  security_mechanism?: string | null;
  actual_response_json?: string | null;
  legitimate_comparison_json?: string | null;
  created_at: string;
}

export interface DashboardStats {
  total_products: number;
  verified_products: number;
  pending_transfers: number;
  completed_transfers: number;
  open_alerts: number;
  rejected_transactions: number;
  registrations_over_time: Array<{ date: string; count: number }>;
  transfers_by_org: Array<{ organisation: string; transfers: number }>;
  alerts_by_category: Array<{ category: string; count: number }>;
}

export interface DashboardActivity {
  id: string;
  product_id: string;
  event: string;
  organisation: string;
  timestamp: string;
  status: string;
}
