"""Authentication and user profile management routes."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models import User, UserProfile
from backend.app.schemas import (
    AddressSchema,
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UserProfileResponse,
    UserProfileUpdate,
    UserResponse,
)
from backend.app.security import create_access_token, get_current_user, hash_password, verify_password
from backend.app.services.commerce import get_or_create_profile

router = APIRouter(prefix="/api", tags=["Auth & Profile"])


def _serialize_user(db: Session, user: User) -> UserResponse:
    profile = get_or_create_profile(db, user)
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=user.phone,
        is_eval_user=user.is_eval_user,
        created_at=user.created_at,
        profile=UserProfileResponse(
            diet=profile.diet,
            allergens=list(profile.allergens or []),
            default_budget=float(profile.default_budget),
            city=profile.city or "",
            addresses=list(profile.addresses or []),
        ),
    )


@router.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip() or email.split("@")[0],
        phone=payload.phone,
        is_eval_user=False,
    )
    db.add(user)
    db.flush()

    profile = UserProfile(
        user_id=user.id,
        diet=payload.diet,
        allergens=payload.allergens,
        default_budget=payload.default_budget,
        city=payload.city.strip(),
        addresses=[],
    )
    db.add(profile)
    db.commit()
    db.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email, is_eval=False)
    return AuthResponse(access_token=token, user=_serialize_user(db, user))


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email, User.is_active.is_(True)).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    token = create_access_token(user_id=user.id, email=user.email, is_eval=user.is_eval_user)
    return AuthResponse(access_token=token, user=_serialize_user(db, user))


@router.get("/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user(db, current_user)


@router.get("/profile", response_model=UserResponse)
def get_profile(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user(db, current_user)


@router.put("/profile", response_model=UserResponse)
def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = get_or_create_profile(db, current_user)
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    if payload.diet is not None:
        profile.diet = payload.diet
    if payload.allergens is not None:
        profile.allergens = payload.allergens
    if payload.default_budget is not None:
        profile.default_budget = float(payload.default_budget)
    if payload.city is not None:
        profile.city = payload.city.strip()
    if payload.addresses is not None:
        normalized = []
        for idx, addr in enumerate(payload.addresses):
            d = addr.model_dump()
            if not d.get("id"):
                d["id"] = str(uuid.uuid4())[:8]
            normalized.append(d)
        if normalized and not any(a.get("is_default") for a in normalized):
            normalized[0]["is_default"] = True
        profile.addresses = normalized

    db.commit()
    db.refresh(current_user)
    return _serialize_user(db, current_user)


@router.post("/profile/addresses", response_model=UserResponse)
def add_address(
    payload: AddressSchema,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = get_or_create_profile(db, current_user)
    addresses = list(profile.addresses or [])
    new_addr = payload.model_dump()
    new_addr["id"] = str(uuid.uuid4())[:8]
    if new_addr.get("is_default") or not addresses:
        for a in addresses:
            a["is_default"] = False
        new_addr["is_default"] = True
    addresses.append(new_addr)
    profile.addresses = addresses
    db.commit()
    db.refresh(current_user)
    return _serialize_user(db, current_user)


@router.delete("/profile/addresses/{address_id}", response_model=UserResponse)
def delete_address(
    address_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = get_or_create_profile(db, current_user)
    addresses = [a for a in (profile.addresses or []) if a.get("id") != address_id]
    if addresses and not any(a.get("is_default") for a in addresses):
        addresses[0]["is_default"] = True
    profile.addresses = addresses
    db.commit()
    db.refresh(current_user)
    return _serialize_user(db, current_user)
