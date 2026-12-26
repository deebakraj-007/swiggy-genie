"""Shopping cart routes."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models import User
from backend.app.schemas import AddToCartRequest, UpdateCartItemRequest
from backend.app.security import get_current_user
from backend.app.services.commerce import (
    CommerceError,
    add_to_cart,
    clear_cart,
    remove_cart_item,
    update_cart_item,
    view_cart,
)

router = APIRouter(prefix="/api/cart", tags=["Cart"])


@router.get("")
def get_cart(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return view_cart(db, current_user)


@router.post("/items")
def add_item(
    payload: AddToCartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return add_to_cart(
            db=db,
            user=current_user,
            dish_id=payload.dish_id,
            quantity=payload.quantity,
            special_instructions=payload.special_instructions,
            replace_restaurant=payload.replace_restaurant,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code, "details": exc.details})


@router.patch("/items/{item_id}")
def update_item(
    item_id: int,
    payload: UpdateCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return update_cart_item(
            db=db,
            user=current_user,
            cart_item_id=item_id,
            quantity=payload.quantity,
            special_instructions=payload.special_instructions,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code})


@router.delete("/items/{item_id}")
def delete_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return remove_cart_item(db=db, user=current_user, cart_item_id=item_id)
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"message": exc.message, "code": exc.code})


@router.post("/clear")
def clear_user_cart(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return clear_cart(db, current_user)
