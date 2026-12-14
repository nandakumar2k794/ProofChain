from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Organisation, User
from app.schemas import (
    LoginRequest,
    LoginResponse,
    OrganisationCreate,
    OrganisationResponse,
    UserResponse,
)
from app.security.auth import (
    create_access_token,
    get_current_user,
    require_roles,
    verify_password,
)
from app.security.crypto import generate_ed25519_keypair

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
    _: User = Depends(require_roles("ADMIN")),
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
    db.commit()
    db.refresh(org)
    return org
