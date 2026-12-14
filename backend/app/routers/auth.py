from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Organisation, SigningKey, User
from app.schemas import (
    KeyRevokeRequest,
    LoginRequest,
    LoginResponse,
    OrganisationCreate,
    OrganisationResponse,
    SigningKeyResponse,
    UserResponse,
)
from app.security.auth import (
    create_access_token,
    get_current_user,
    require_roles,
    verify_password,
)
from app.security.crypto import generate_ed25519_keypair
from app.services.audit_service import log_audit_event

router = APIRouter(prefix="/api", tags=["Auth & Organisations"])


def _user_to_response(user: User) -> UserResponse:
    org = user.organisation
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        organisation_id=user.organisation_id,
        organisation_name=org.name if org else "Unknown",
        organisation_code=org.org_code if org else "UNKNOWN",
        organisation_location=org.location if org else "Unknown",
        is_active=user.is_active,
    )


@router.post("/auth/login", response_model=LoginResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower().strip()).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is disabled.",
        )
    token = create_access_token(user)
    return LoginResponse(access_token=token, user=_user_to_response(user))


@router.get("/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return _user_to_response(current_user)


@router.get("/organisations", response_model=List[OrganisationResponse])
def list_organisations(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return db.query(Organisation).order_by(Organisation.id.asc()).all()


@router.post("/organisations", response_model=OrganisationResponse, status_code=status.HTTP_201_CREATED)
def create_organisation(
    req: OrganisationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    code = req.org_code.strip().upper()
    if db.query(Organisation).filter(Organisation.org_code == code).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Organisation code '{code}' already exists.",
        )
    priv_b64, pub_b64, key_id = generate_ed25519_keypair()
    org = Organisation(
        org_code=code,
        name=req.name.strip(),
        role=req.role,
        location=req.location.strip(),
        public_key_b64=pub_b64,
        private_key_b64=priv_b64,
        key_id=key_id,
        is_authorised=True,
    )
    db.add(org)
    db.flush()
    db.add(
        SigningKey(
            key_id=key_id,
            organisation_id=org.id,
            algorithm="Ed25519",
            public_key_b64=pub_b64,
            private_key_b64=priv_b64,
            status="ACTIVE",
        )
    )
    log_audit_event(
        db=db,
        action="ORGANISATION_CREATED",
        resource_type="ORGANISATION",
        resource_id=code,
        outcome="SUCCESS",
        details=f"Created {org.name} ({org.role}) with key {key_id}",
        user=current_user,
    )
    db.commit()
    db.refresh(org)
    return org


def _key_to_response(k: SigningKey) -> SigningKeyResponse:
    org = k.organisation
    return SigningKeyResponse(
        id=k.id,
        key_id=k.key_id,
        organisation_id=k.organisation_id,
        organisation_name=org.name if org else "Unknown",
        organisation_code=org.org_code if org else "UNKNOWN",
        organisation_role=org.role if org else "UNKNOWN",
        algorithm=k.algorithm,
        public_key_b64=k.public_key_b64,
        status=k.status,
        created_at=k.created_at,
        revoked_at=k.revoked_at,
        revocation_reason=k.revocation_reason,
    )


@router.get("/keys", response_model=List[SigningKeyResponse])
def list_public_keys(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    keys = db.query(SigningKey).order_by(SigningKey.created_at.desc()).all()
    return [_key_to_response(k) for k in keys]


@router.post("/organisations/{org_id}/rotate-key", response_model=SigningKeyResponse)
def rotate_organisation_key(
    org_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    org = db.query(Organisation).filter(Organisation.id == org_id).first()
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organisation not found.")

    active_keys = (
        db.query(SigningKey)
        .filter(SigningKey.organisation_id == org.id, SigningKey.status == "ACTIVE")
        .all()
    )
    for ak in active_keys:
        ak.status = "ROTATED"

    priv_b64, pub_b64, new_key_id = generate_ed25519_keypair()
    new_key = SigningKey(
        key_id=new_key_id,
        organisation_id=org.id,
        algorithm="Ed25519",
        public_key_b64=pub_b64,
        private_key_b64=priv_b64,
        status="ACTIVE",
    )
    db.add(new_key)
    org.key_id = new_key_id
    org.public_key_b64 = pub_b64
    org.private_key_b64 = priv_b64
    org.is_authorised = True

    log_audit_event(
        db=db,
        action="KEY_ROTATED",
        resource_type="SIGNING_KEY",
        resource_id=new_key_id,
        outcome="SUCCESS",
        details=f"Rotated signing key for {org.name} to {new_key_id}",
        user=current_user,
    )
    db.commit()
    db.refresh(new_key)
    return _key_to_response(new_key)


@router.post("/keys/{key_id}/revoke", response_model=SigningKeyResponse)
def revoke_signing_key(
    key_id: str,
    req: KeyRevokeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN")),
):
    key = db.query(SigningKey).filter(SigningKey.key_id == key_id).first()
    if not key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Signing key not found.")
    if key.status == "REVOKED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Key is already revoked.")

    key.status = "REVOKED"
    key.revoked_at = datetime.now(timezone.utc)
    key.revocation_reason = req.reason

    org = key.organisation
    if org and org.key_id == key.key_id:
        org.is_authorised = False

    log_audit_event(
        db=db,
        action="KEY_REVOKED",
        resource_type="SIGNING_KEY",
        resource_id=key.key_id,
        outcome="SUCCESS",
        details=f"Revoked key {key.key_id}: {req.reason}",
        user=current_user,
    )
    db.commit()
    db.refresh(key)
    return _key_to_response(key)
