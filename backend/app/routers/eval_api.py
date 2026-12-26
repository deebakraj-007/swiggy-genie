"""Mandatory evaluation token endpoint: POST /api/eval/token."""

import secrets
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models import User, UserProfile
from backend.app.schemas import EvalTokenRequest, EvalTokenResponse
from backend.app.security import create_access_token, hash_password

router = APIRouter(prefix="/api/eval", tags=["Evaluation"])


@router.post("/token", response_model=EvalTokenResponse)
def issue_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)):
    """Create a fresh isolated test user with the specified profile and return its bearer token."""
    uid = uuid.uuid4().hex[:12]
    email = f"eval-{payload.diet}-{uid}@twiggy-eval.local"
    random_password = secrets.token_urlsafe(24)

    user = User(
        email=email,
        password_hash=hash_password(random_password),
        full_name=f"Eval User ({payload.diet.upper()})",
        is_eval_user=True,
        is_active=True,
    )
    db.add(user)
    db.flush()

    profile = UserProfile(
        user_id=user.id,
        diet=payload.diet,
        allergens=payload.allergens,
        default_budget=float(payload.budget),
        city=payload.city.strip(),
        addresses=[
            {
                "id": f"eval-{uid[:6]}",
                "label": "Eval Address",
                "line1": "100 Evaluation Avenue",
                "area": "Central",
                "city": payload.city.strip(),
                "pincode": "600001",
                "is_default": True,
            }
        ],
    )
    db.add(profile)
    db.commit()
    db.refresh(user)

    token = create_access_token(
        user_id=user.id,
        email=user.email,
        is_eval=True,
        extra_claims={"diet": profile.diet, "city": profile.city},
    )
    return EvalTokenResponse(token=token)
