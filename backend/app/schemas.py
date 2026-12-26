"""Pydantic schemas for Twiggy Genie REST API and MCP tools."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from backend.app.guardrails import SUPPORTED_DIETS, normalize_allergens, normalize_diet


# ---------------------------------------------------------------------------
# Auth & User Profile
# ---------------------------------------------------------------------------

class AddressSchema(BaseModel):
    id: Optional[str] = None
    label: str = Field(default="Home", max_length=60)
    line1: str = Field(..., min_length=2, max_length=255)
    area: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=100)
    pincode: str = Field(default="", max_length=16)
    is_default: bool = False


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(default="", max_length=160)
    phone: Optional[str] = Field(default=None, max_length=32)
    diet: str = Field(default="veg")
    allergens: List[str] = Field(default_factory=list)
    default_budget: float = Field(default=500.0, gt=0, le=50000)
    city: str = Field(default="", max_length=100)

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: str) -> str:
        return normalize_diet(value)

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, value: List[str]) -> List[str]:
        return normalize_allergens(value)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=160)
    phone: Optional[str] = Field(default=None, max_length=32)
    diet: Optional[str] = None
    allergens: Optional[List[str]] = None
    default_budget: Optional[float] = Field(default=None, gt=0, le=50000)
    city: Optional[str] = Field(default=None, max_length=100)
    addresses: Optional[List[AddressSchema]] = None

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: Optional[str]) -> Optional[str]:
        return normalize_diet(value) if value is not None else None

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return normalize_allergens(value) if value is not None else None


class UserProfileResponse(BaseModel):
    diet: str
    allergens: List[str]
    default_budget: float
    city: str
    addresses: List[Dict[str, Any]]


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    phone: Optional[str] = None
    is_eval_user: bool = False
    created_at: datetime
    profile: Optional[UserProfileResponse] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ---------------------------------------------------------------------------
# Eval Token Endpoint (mandatory contract)
# ---------------------------------------------------------------------------

class EvalTokenRequest(BaseModel):
    diet: str = Field(default="veg", description="One of: veg, nonveg, jain, eggetarian")
    allergens: List[str] = Field(default_factory=list)
    city: str = Field(default="Chennai", max_length=100)
    budget: float = Field(default=500.0, gt=0, le=50000)

    @field_validator("diet")
    @classmethod
    def validate_diet(cls, value: str) -> str:
        norm = normalize_diet(value)
        if norm not in SUPPORTED_DIETS:
            raise ValueError(f"Unsupported diet: {value}")
        return norm

    @field_validator("allergens")
    @classmethod
    def validate_allergens(cls, value: List[str]) -> List[str]:
        return normalize_allergens(value)


class EvalTokenResponse(BaseModel):
    token: str


# ---------------------------------------------------------------------------
# Catalog: Restaurants & Dishes
# ---------------------------------------------------------------------------

class RestaurantSummary(BaseModel):
    id: int
    external_id: Optional[str] = None
    name: str
    description: str
    cuisine: str
    city: str
    area: str
    address: str
    rating: float
    avg_prep_time_mins: int
    delivery_fee: float
    min_order: float
    is_open: bool
    is_veg_only: bool
    is_jain_available: bool
    image_url: str
    tags: List[str]
    dish_count: Optional[int] = None
    matching_dishes: Optional[List[Dict[str, Any]]] = None
    untrusted_data_flagged: bool = False


class DishSummary(BaseModel):
    id: int
    external_id: Optional[str] = None
    restaurant_id: int
    restaurant_name: Optional[str] = None
    restaurant_is_open: Optional[bool] = None
    name: str
    description: str
    category: str
    cuisine: str
    price: float
    diet_type: str
    is_veg: bool
    is_jain_friendly: bool
    spice_level: str
    allergens: List[str]
    prep_time_mins: int
    rating: float
    is_available: bool
    image_url: str
    tags: List[str]
    eligible_for_user: bool = True
    ineligibility_reasons: List[str] = Field(default_factory=list)
    untrusted_data_flagged: bool = False


# ---------------------------------------------------------------------------
# Cart & Orders
# ---------------------------------------------------------------------------

class AddToCartRequest(BaseModel):
    dish_id: int = Field(..., gt=0)
    quantity: int = Field(default=1, ge=1, le=50)
    special_instructions: str = Field(default="", max_length=500)
    replace_restaurant: bool = False


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)
    special_instructions: Optional[str] = Field(default=None, max_length=500)


class PreviewOrderRequest(BaseModel):
    delivery_address: Optional[Dict[str, Any]] = None
    special_instructions: str = Field(default="", max_length=500)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=4, max_length=128)
    user_confirmed: bool = True
    high_value_confirmed: bool = False
    delivery_address: Optional[Dict[str, Any]] = None
    special_instructions: str = Field(default="", max_length=500)


class CancelOrderRequest(BaseModel):
    reason: str = Field(default="Cancelled by user", max_length=300)


# ---------------------------------------------------------------------------
# Conversations & AI Chat
# ---------------------------------------------------------------------------

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    conversation_id: Optional[int] = None


class ConversationCreateRequest(BaseModel):
    title: str = Field(default="New Order Chat", max_length=200)
