"""Order preview, placement, tracking, cancellation, and lifecycle simulator routes."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from backend.app.database import get_db
from backend.app.models import Order, User
from backend.app.schemas import CancelOrderRequest, PlaceOrderRequest, PreviewOrderRequest
from backend.app.security import get_current_user
from backend.app.services.commerce import (
    CommerceError,
    ORDER_LIFECYCLE,
    advance_order_status,
    cancel_order,
    place_order,
    preview_order,
    serialize_order,
    track_order,
)

router = APIRouter(prefix="/api/orders", tags=["Orders"])


@router.get("")
def list_orders(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.restaurant))
        .filter(Order.user_id == current_user.id)
        .order_by(Order.placed_at.desc())
        .all()
    )
    results = []
    for o in orders:
        data = serialize_order(o)
        data["lifecycle_steps"] = ORDER_LIFECYCLE
        data["current_step_index"] = ORDER_LIFECYCLE.index(o.status) if o.status in ORDER_LIFECYCLE else -1
        results.append(data)
    return {"count": len(results), "orders": results}


@router.post("/preview")
def preview(
    payload: PreviewOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return preview_order(
            db=db,
            user=current_user,
            delivery_address=payload.delivery_address,
            special_instructions=payload.special_instructions,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code, "details": exc.details})


@router.post("/place")
def place(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return place_order(
            db=db,
            user=current_user,
            confirmation_id=payload.confirmation_id,
            user_confirmed=payload.user_confirmed,
            high_value_confirmed=payload.high_value_confirmed,
            delivery_address=payload.delivery_address,
            special_instructions=payload.special_instructions,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code, "details": exc.details})


@router.get("/{order_id}")
def get_order(
    order_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return track_order(db=db, user=current_user, order_id=order_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code})


@router.post("/{order_id}/cancel")
def cancel(
    order_id: int,
    payload: CancelOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return cancel_order(db=db, user=current_user, order_id=order_id, reason=payload.reason)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code})


@router.post("/{order_id}/advance")
def simulate_next_status(
    order_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return advance_order_status(db=db, user=current_user, order_id=order_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code})
