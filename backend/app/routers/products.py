from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Product, User
from app.schemas import (
    CustodyEventResponse,
    ProductCreate,
    ProductDetailResponse,
    ProductResponse,
    ProductVerifyRequest,
    ProductVerifyResponse,
    QRCodeResponse,
)
from app.security.auth import get_current_user, require_roles
from app.services.product_service import (
    build_custody_event_responses,
    build_product_alerts_responses,
    build_product_response,
    build_product_scans_responses,
    get_product_qr,
    register_product,
    verify_product,
)

router = APIRouter(prefix="/api/products", tags=["Products"])


@router.post("", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
def create_product_endpoint(
    req: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("MANUFACTURER")),
):
    product = register_product(db, current_user, req)
    return build_product_response(product)


@router.get("", response_model=List[ProductResponse])
def list_products(
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = db.query(Product)
    if status_filter:
        query = query.filter(Product.status == status_filter)
    products = query.order_by(Product.created_at.desc()).all()
    if search:
        s = search.lower().strip()
        products = [
            p
            for p in products
            if s in p.product_id.lower()
            or s in p.name.lower()
            or s in p.batch_number.lower()
            or s in p.category.lower()
        ]
    return [build_product_response(p) for p in products]


@router.post("/verify", response_model=ProductVerifyResponse)
def verify_product_endpoint(
    req: ProductVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return verify_product(db, req, current_user)


@router.get("/{product_id}", response_model=ProductDetailResponse)
def get_product_endpoint(
    product_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    product = db.query(Product).filter(Product.product_id == product_id.upper()).first()
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{product_id}' not found.",
        )
    base = build_product_response(product)
    history = build_custody_event_responses(db, product.product_id)
    scans = build_product_scans_responses(db, product.product_id)
    alerts = build_product_alerts_responses(db, product.product_id)
    return ProductDetailResponse(
        **base.model_dump(),
        canonical_payload=product.signature.canonical_payload if product.signature else None,
        custody_history=history,
        scan_history=scans,
        alerts=alerts,
    )


@router.get("/{product_id}/qr", response_model=QRCodeResponse)
def get_product_qr_endpoint(
    product_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return get_product_qr(db, product_id.upper())


@router.get("/{product_id}/history", response_model=List[CustodyEventResponse])
def get_product_history_endpoint(
    product_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    product = db.query(Product).filter(Product.product_id == product_id.upper()).first()
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product '{product_id}' not found.",
        )
    return build_custody_event_responses(db, product.product_id)
