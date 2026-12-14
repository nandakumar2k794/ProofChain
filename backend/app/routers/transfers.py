from typing import List, Optional

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CustodyTransfer, User
from app.schemas import TransferActionRequest, TransferCreateRequest, TransferResponse
from app.security.auth import get_current_user, require_roles
from app.services.transfer_service import (
    accept_transfer,
    build_transfer_response,
    initiate_transfer,
    reject_transfer,
)

router = APIRouter(prefix="/api/transfers", tags=["Custody Transfers"])


@router.post("", response_model=TransferResponse, status_code=status.HTTP_201_CREATED)
def create_transfer_endpoint(
    req: TransferCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("MANUFACTURER", "DISTRIBUTOR", "TRANSPORTER")),
):
    transfer = initiate_transfer(db, current_user, req)
    return build_transfer_response(transfer)


@router.post("/{transfer_id}/accept", response_model=TransferResponse)
def accept_transfer_endpoint(
    transfer_id: str,
    req: TransferActionRequest = TransferActionRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DISTRIBUTOR", "TRANSPORTER", "RETAILER")),
):
    transfer = accept_transfer(db, current_user, transfer_id, req)
    return build_transfer_response(transfer)


@router.post("/{transfer_id}/reject", response_model=TransferResponse)
def reject_transfer_endpoint(
    transfer_id: str,
    req: TransferActionRequest = TransferActionRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DISTRIBUTOR", "TRANSPORTER", "RETAILER")),
):
    transfer = reject_transfer(db, current_user, transfer_id, req)
    return build_transfer_response(transfer)


@router.get("", response_model=List[TransferResponse])
def list_transfers_endpoint(
    status_filter: Optional[str] = None,
    product_id: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(CustodyTransfer)
    if status_filter:
        query = query.filter(CustodyTransfer.status == status_filter.upper())
    if product_id:
        query = query.filter(CustodyTransfer.product_id == product_id.upper())
    # Non-admin users see transfers relevant to their org or all for audit visibility
    transfers = query.order_by(CustodyTransfer.created_at.desc()).all()
    return [build_transfer_response(t) for t in transfers]
