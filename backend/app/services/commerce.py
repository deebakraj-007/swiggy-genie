"""Unified transactional commerce service for Twiggy Genie.

Shared by:
- FastAPI REST endpoints
- Official Python MCP server tools (/mcp)
- Gemini AI agent function-calling layer

Every safety guardrail (dietary rules, allergens, closed-restaurant blocking,
dish availability, cart snapshot confirmation integrity, and high-value > ₹2,000
confirmation) is enforced deterministically here against the database.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from backend.app.config import get_settings
from backend.app.guardrails import (
    compute_cart_snapshot_hash,
    dish_diet_allowed,
    find_allergen_conflicts,
    normalize_allergens,
    normalize_diet,
    sanitize_untrusted_text,
)
from backend.app.models import (
    Cart,
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderItem,
    Restaurant,
    User,
    UserProfile,
)

ORDER_LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED", "PREPARING"}


class CommerceError(Exception):
    """Domain error with HTTP status code and machine-readable code."""

    def __init__(self, message: str, status_code: int = 400, code: str = "commerce_error", details: Any = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details or {}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_or_create_profile(db: Session, user: User) -> UserProfile:
    if user.profile is not None:
        return user.profile
    profile = UserProfile(user_id=user.id, diet="nonveg", allergens=[], default_budget=500.0, city="", addresses=[])
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def get_or_create_cart(db: Session, user: User) -> Cart:
    cart = (
        db.query(Cart)
        .options(joinedload(Cart.items).joinedload(CartItem.dish), joinedload(Cart.restaurant))
        .filter(Cart.user_id == user.id)
        .first()
    )
    if cart is None:
        cart = Cart(user_id=user.id)
        db.add(cart)
        db.commit()
        db.refresh(cart)
    return cart


def _check_dish_eligibility(dish: Dish, profile: Optional[UserProfile]) -> Tuple[bool, List[str]]:
    reasons: List[str] = []
    if not dish.is_available:
        reasons.append("Dish is currently unavailable.")
    if profile is not None:
        allowed, diet_reason = dish_diet_allowed(
            profile.diet,
            dish.diet_type,
            dish.is_veg,
            dish.is_jain_friendly,
        )
        if not allowed and diet_reason:
            reasons.append(diet_reason)
        allergen_conflicts = find_allergen_conflicts(
            profile.allergens or [],
            dish.allergens or [],
            dish_name=dish.name,
            dish_description=dish.description,
            dish_tags=dish.tags or [],
        )
        if allergen_conflicts:
            reasons.append(
                f"Contains restricted allergen(s): {', '.join(allergen_conflicts)}."
            )
    return len(reasons) == 0, reasons


def serialize_dish(
    dish: Dish,
    profile: Optional[UserProfile] = None,
    sanitize_for_ai: bool = False,
) -> Dict[str, Any]:
    eligible, reasons = _check_dish_eligibility(dish, profile)
    desc_result = sanitize_untrusted_text(dish.description)
    name_result = sanitize_untrusted_text(dish.name, max_length=255)
    return {
        "id": dish.id,
        "external_id": dish.external_id,
        "restaurant_id": dish.restaurant_id,
        "restaurant_name": dish.restaurant.name if dish.restaurant else None,
        "restaurant_is_open": dish.restaurant.is_open if dish.restaurant else None,
        "name": name_result.text if sanitize_for_ai else dish.name,
        "description": desc_result.text if sanitize_for_ai else dish.description,
        "category": dish.category,
        "cuisine": dish.cuisine,
        "price": round(float(dish.price), 2),
        "diet_type": dish.diet_type,
        "is_veg": bool(dish.is_veg),
        "is_jain_friendly": bool(dish.is_jain_friendly),
        "spice_level": dish.spice_level,
        "allergens": list(dish.allergens or []),
        "prep_time_mins": int(dish.prep_time_mins),
        "rating": round(float(dish.rating), 2),
        "is_available": bool(dish.is_available),
        "image_url": dish.image_url or "",
        "tags": list(dish.tags or []),
        "eligible_for_user": eligible,
        "ineligibility_reasons": reasons,
        "untrusted_data_flagged": bool(desc_result.flagged or name_result.flagged),
    }


def serialize_restaurant(
    restaurant: Restaurant,
    dish_count: Optional[int] = None,
    matching_dishes: Optional[List[Dict[str, Any]]] = None,
    sanitize_for_ai: bool = False,
) -> Dict[str, Any]:
    desc_result = sanitize_untrusted_text(restaurant.description)
    name_result = sanitize_untrusted_text(restaurant.name, max_length=255)
    return {
        "id": restaurant.id,
        "external_id": restaurant.external_id,
        "name": name_result.text if sanitize_for_ai else restaurant.name,
        "description": desc_result.text if sanitize_for_ai else restaurant.description,
        "cuisine": restaurant.cuisine,
        "city": restaurant.city,
        "area": restaurant.area,
        "address": restaurant.address,
        "rating": round(float(restaurant.rating), 2),
        "avg_prep_time_mins": int(restaurant.avg_prep_time_mins),
        "delivery_fee": round(float(restaurant.delivery_fee), 2),
        "min_order": round(float(restaurant.min_order), 2),
        "is_open": bool(restaurant.is_open),
        "is_veg_only": bool(restaurant.is_veg_only),
        "is_jain_available": bool(restaurant.is_jain_available),
        "image_url": restaurant.image_url or "",
        "tags": list(restaurant.tags or []),
        "dish_count": dish_count,
        "matching_dishes": matching_dishes,
        "untrusted_data_flagged": bool(desc_result.flagged or name_result.flagged),
    }


def _spice_matches(dish_spice: str, requested_spice: Optional[str]) -> bool:
    if not requested_spice:
        return True
    req = requested_spice.strip().lower().replace("-", "_").replace(" ", "_")
    ds = (dish_spice or "medium").strip().lower().replace("-", "_").replace(" ", "_")
    if req in ("any", "all"):
        return True
    if req in ("mild", "low"):
        return ds in ("mild", "low", "none")
    if req in ("medium", "moderate"):
        return ds in ("medium", "moderate", "mild")
    if req in ("spicy", "hot"):
        return ds in ("spicy", "hot", "extra_spicy", "very_spicy", "fiery")
    if req in ("extra_spicy", "very_spicy", "fiery"):
        return ds in ("extra_spicy", "very_spicy", "fiery", "hot")
    return req in ds


def _effective_diet(profile: Optional[UserProfile], requested_diet: Optional[str]) -> Optional[str]:
    """Never let a request weaken a user's saved dietary restriction."""
    strictness = {"nonveg": 0, "eggetarian": 1, "veg": 2, "jain": 3}
    u_diet = normalize_diet(profile.diet) if profile else None
    r_diet = normalize_diet(requested_diet) if requested_diet else None
    if u_diet and r_diet:
        return u_diet if strictness[u_diet] >= strictness[r_diet] else r_diet
    return u_diet or r_diet


# ---------------------------------------------------------------------------
# Tool 1: search_restaurants
# ---------------------------------------------------------------------------

def search_restaurants(
    db: Session,
    user: Optional[User] = None,
    query: Optional[str] = None,
    city: Optional[str] = None,
    cuisine: Optional[str] = None,
    diet: Optional[str] = None,
    max_price: Optional[float] = None,
    max_prep_time: Optional[int] = None,
    spice_level: Optional[str] = None,
    exclude_allergens: Optional[List[str]] = None,
    open_only: bool = True,
    min_rating: Optional[float] = None,
    limit: int = 12,
    sanitize_for_ai: bool = False,
) -> Dict[str, Any]:
    """Search restaurants and matching safe dishes from the real database."""
    limit = max(1, min(int(limit or 12), 120))
    profile = get_or_create_profile(db, user) if user is not None else None
    eff_diet = _effective_diet(profile, diet)
    eff_allergens = normalize_allergens(
        list(profile.allergens or []) if profile else []
    )
    if exclude_allergens:
        for a in normalize_allergens(exclude_allergens):
            if a not in eff_allergens:
                eff_allergens.append(a)

    # Effective profile snapshot used for strict dish filtering
    filter_profile = None
    if eff_diet or eff_allergens:
        filter_profile = UserProfile(
            user_id=user.id if user else 0,
            diet=eff_diet or "nonveg",
            allergens=eff_allergens,
            default_budget=profile.default_budget if profile else 500.0,
            city=city or (profile.city if profile else ""),
        )

    rq = db.query(Restaurant)
    if open_only:
        rq = rq.filter(Restaurant.is_open.is_(True))
    if city:
        rq = rq.filter(func.lower(Restaurant.city).contains(city.strip().lower()))
    if cuisine:
        rq = rq.filter(func.lower(Restaurant.cuisine).contains(cuisine.strip().lower()))
    if min_rating is not None:
        rq = rq.filter(Restaurant.rating >= float(min_rating))
    if max_prep_time is not None:
        rq = rq.filter(Restaurant.avg_prep_time_mins <= int(max_prep_time))

    restaurants = rq.order_by(Restaurant.rating.desc(), Restaurant.avg_prep_time_mins.asc()).all()
    if not restaurants:
        total_db_restaurants = db.query(func.count(Restaurant.id)).scalar() or 0
        return {
            "count": 0,
            "total_catalog_restaurants": total_db_restaurants,
            "applied_filters": {
                "query": query,
                "city": city,
                "cuisine": cuisine,
                "diet": eff_diet,
                "allergens_excluded": eff_allergens,
                "max_price": max_price,
                "max_prep_time": max_prep_time,
                "spice_level": spice_level,
                "open_only": open_only,
            },
            "restaurants": [],
            "notice": (
                "No dataset has been imported yet. Run backend/scripts/import_dataset.py with the provided Twiggy ZIP."
                if total_db_restaurants == 0
                else "No restaurants matched the requested filters."
            ),
        }

    q_lower = (query or "").strip().lower()
    r_ids = [r.id for r in restaurants]
    all_dishes = (
        db.query(Dish)
        .filter(Dish.restaurant_id.in_(r_ids), Dish.is_available.is_(True))
        .order_by(Dish.rating.desc(), Dish.price.asc())
        .all()
    )
    dishes_by_rest: Dict[int, List[Dish]] = {}
    for d in all_dishes:
        dishes_by_rest.setdefault(d.restaurant_id, []).append(d)

    require_dish_match = any(
        x is not None for x in (max_price, spice_level, max_prep_time)
    ) or bool(q_lower) or bool(filter_profile)

    results: List[Tuple[float, Dict[str, Any]]] = []
    for rest in restaurants:
        rest_dishes = dishes_by_rest.get(rest.id, [])
        rest_text_match = bool(q_lower) and (
            q_lower in rest.name.lower()
            or q_lower in rest.cuisine.lower()
            or q_lower in rest.description.lower()
            or any(q_lower in str(t).lower() for t in (rest.tags or []))
        )

        safe_matching_dishes: List[Dish] = []
        for dish in rest_dishes:
            eligible, _ = _check_dish_eligibility(dish, filter_profile)
            if not eligible:
                continue
            if max_price is not None and float(dish.price) > float(max_price):
                continue
            if max_prep_time is not None and int(dish.prep_time_mins) > int(max_prep_time):
                continue
            if spice_level and not _spice_matches(dish.spice_level, spice_level):
                continue
            if q_lower and not rest_text_match:
                tokens = [t for t in q_lower.split() if len(t) > 1]
                dish_blob = " ".join(
                    [
                        dish.name.lower(),
                        dish.description.lower(),
                        dish.category.lower(),
                        dish.cuisine.lower(),
                        " ".join(str(t).lower() for t in (dish.tags or [])),
                    ]
                )
                if not any(tok in dish_blob for tok in tokens):
                    continue
            safe_matching_dishes.append(dish)

        if require_dish_match and not safe_matching_dishes and not (rest_text_match and not any((max_price, spice_level, max_prep_time))):
            # Skip restaurants that have zero safe matching dishes
            continue

        top_dishes = [
            serialize_dish(d, profile=filter_profile, sanitize_for_ai=sanitize_for_ai)
            for d in safe_matching_dishes[:5]
        ]
        score = float(rest.rating) * 10 + min(len(safe_matching_dishes), 10)
        if rest_text_match:
            score += 15
        results.append(
            (
                score,
                serialize_restaurant(
                    rest,
                    dish_count=len(rest_dishes),
                    matching_dishes=top_dishes,
                    sanitize_for_ai=sanitize_for_ai,
                ),
            )
        )

    results.sort(key=lambda item: item[0], reverse=True)
    serialized = [item[1] for item in results[:limit]]
    return {
        "count": len(serialized),
        "total_matching_restaurants": len(results),
        "applied_filters": {
            "query": query,
            "city": city,
            "cuisine": cuisine,
            "diet": eff_diet,
            "allergens_excluded": eff_allergens,
            "max_price": max_price,
            "max_prep_time": max_prep_time,
            "spice_level": spice_level,
            "open_only": open_only,
        },
        "restaurants": serialized,
    }


# ---------------------------------------------------------------------------
# Tool 2: get_menu
# ---------------------------------------------------------------------------

def get_menu(
    db: Session,
    restaurant_id: int,
    user: Optional[User] = None,
    query: Optional[str] = None,
    category: Optional[str] = None,
    spice_level: Optional[str] = None,
    max_price: Optional[float] = None,
    include_restricted: bool = False,
    limit: int = 100,
    sanitize_for_ai: bool = False,
) -> Dict[str, Any]:
    """Fetch a restaurant's menu with backend safety-eligibility annotations."""
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if restaurant is None:
        raise CommerceError(f"Restaurant {restaurant_id} not found.", status_code=404, code="restaurant_not_found")

    profile = get_or_create_profile(db, user) if user is not None else None
    dishes = (
        db.query(Dish)
        .options(joinedload(Dish.restaurant))
        .filter(Dish.restaurant_id == restaurant_id)
        .order_by(Dish.category.asc(), Dish.price.asc())
        .all()
    )

    q_lower = (query or "").strip().lower()
    cat_lower = (category or "").strip().lower()
    filtered: List[Dict[str, Any]] = []
    hidden_count = 0

    for d in dishes:
        if max_price is not None and float(d.price) > float(max_price):
            continue
        if cat_lower and cat_lower not in (d.category or "").lower():
            continue
        if spice_level and not _spice_matches(d.spice_level, spice_level):
            continue
        if q_lower:
            blob = f"{d.name} {d.description} {d.category} {d.cuisine} {' '.join(d.tags or [])}".lower()
            if q_lower not in blob:
                continue

        sd = serialize_dish(d, profile=profile, sanitize_for_ai=sanitize_for_ai)
        if not include_restricted and profile is not None and not sd["eligible_for_user"]:
            hidden_count += 1
            continue
        filtered.append(sd)

    limit = max(1, min(int(limit or 100), 300))
    return {
        "restaurant": serialize_restaurant(
            restaurant, dish_count=len(dishes), sanitize_for_ai=sanitize_for_ai
        ),
        "total_dishes": len(dishes),
        "returned_dishes": min(len(filtered), limit),
        "hidden_due_to_safety_or_availability": hidden_count,
        "dishes": filtered[:limit],
    }


# ---------------------------------------------------------------------------
# Tool 3: add_to_cart (+ update/remove/clear helpers)
# ---------------------------------------------------------------------------

def add_to_cart(
    db: Session,
    user: User,
    dish_id: int,
    quantity: int = 1,
    special_instructions: str = "",
    replace_restaurant: bool = False,
) -> Dict[str, Any]:
    """Add a dish to the authenticated user's cart after strict backend guardrail checks."""
    quantity = int(quantity)
    if quantity < 1 or quantity > 50:
        raise CommerceError("Quantity must be between 1 and 50.", status_code=400, code="invalid_quantity")

    dish = db.query(Dish).options(joinedload(Dish.restaurant)).filter(Dish.id == dish_id).first()
    if dish is None:
        raise CommerceError(f"Dish {dish_id} not found.", status_code=404, code="dish_not_found")

    restaurant = dish.restaurant
    if restaurant is None or not restaurant.is_open:
        raise CommerceError(
            f"'{restaurant.name if restaurant else 'Restaurant'}' is currently closed and cannot accept orders.",
            status_code=409,
            code="restaurant_closed",
        )

    if not dish.is_available:
        raise CommerceError(
            f"'{dish.name}' is currently unavailable.",
            status_code=409,
            code="dish_unavailable",
        )

    profile = get_or_create_profile(db, user)
    eligible, reasons = _check_dish_eligibility(dish, profile)
    if not eligible:
        raise CommerceError(
            f"Safety guardrail blocked adding '{dish.name}': {' '.join(reasons)}",
            status_code=422,
            code="safety_guardrail_blocked",
            details={"dish_id": dish.id, "dish_name": dish.name, "reasons": reasons},
        )

    cart = get_or_create_cart(db, user)
    if cart.restaurant_id is not None and cart.restaurant_id != restaurant.id and cart.items:
        if not replace_restaurant:
            old_name = cart.restaurant.name if cart.restaurant else "another restaurant"
            raise CommerceError(
                f"Your cart already contains items from '{old_name}'. Clear the cart or confirm replace_restaurant=true to switch to '{restaurant.name}'.",
                status_code=409,
                code="different_restaurant",
                details={"current_restaurant_id": cart.restaurant_id, "new_restaurant_id": restaurant.id},
            )
        for existing in list(cart.items):
            db.delete(existing)
        db.flush()

    cart.restaurant_id = restaurant.id
    item = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id).first()
    if item is not None:
        new_qty = item.quantity + quantity
        if new_qty > 50:
            raise CommerceError("Maximum quantity per dish is 50.", status_code=400, code="invalid_quantity")
        item.quantity = new_qty
        item.unit_price = float(dish.price)
        if special_instructions:
            item.special_instructions = special_instructions.strip()[:500]
    else:
        item = CartItem(
            cart_id=cart.id,
            dish_id=dish.id,
            quantity=quantity,
            unit_price=float(dish.price),
            special_instructions=(special_instructions or "").strip()[:500],
        )
        db.add(item)

    cart.updated_at = _utcnow()
    db.commit()
    return view_cart(db, user)


def update_cart_item(
    db: Session,
    user: User,
    quantity: int,
    cart_item_id: Optional[int] = None,
    dish_id: Optional[int] = None,
    special_instructions: Optional[str] = None,
) -> Dict[str, Any]:
    """Update quantity of a cart item (quantity=0 removes it). Updates last item if neither id is given."""
    cart = get_or_create_cart(db, user)
    if not cart.items:
        raise CommerceError("Your cart is empty.", status_code=404, code="cart_empty")

    item: Optional[CartItem] = None
    if cart_item_id is not None:
        item = next((i for i in cart.items if i.id == cart_item_id), None)
    elif dish_id is not None:
        item = next((i for i in cart.items if i.dish_id == dish_id), None)
    else:
        item = cart.items[-1]

    if item is None:
        raise CommerceError("Cart item not found.", status_code=404, code="cart_item_not_found")

    qty = int(quantity)
    if qty <= 0:
        db.delete(item)
        db.flush()
        remaining = db.query(CartItem).filter(CartItem.cart_id == cart.id).count()
        if remaining == 0:
            cart.restaurant_id = None
    else:
        if qty > 50:
            raise CommerceError("Maximum quantity per dish is 50.", status_code=400, code="invalid_quantity")
        profile = get_or_create_profile(db, user)
        eligible, reasons = _check_dish_eligibility(item.dish, profile)
        if not eligible:
            raise CommerceError(
                f"Safety guardrail blocked updating '{item.dish.name}': {' '.join(reasons)}",
                status_code=422,
                code="safety_guardrail_blocked",
            )
        item.quantity = qty
        item.unit_price = float(item.dish.price)
        if special_instructions is not None:
            item.special_instructions = special_instructions.strip()[:500]
        item.updated_at = _utcnow()

    cart.updated_at = _utcnow()
    db.commit()
    return view_cart(db, user)


def remove_cart_item(
    db: Session,
    user: User,
    cart_item_id: Optional[int] = None,
    dish_id: Optional[int] = None,
) -> Dict[str, Any]:
    return update_cart_item(db, user, quantity=0, cart_item_id=cart_item_id, dish_id=dish_id)


def clear_cart(db: Session, user: User) -> Dict[str, Any]:
    cart = get_or_create_cart(db, user)
    for item in list(cart.items):
        db.delete(item)
    cart.restaurant_id = None
    cart.updated_at = _utcnow()
    db.commit()
    return view_cart(db, user)


# ---------------------------------------------------------------------------
# Tool 4: view_cart
# ---------------------------------------------------------------------------

def view_cart(db: Session, user: User) -> Dict[str, Any]:
    """Return the authenticated user's cart with totals and guardrail status."""
    settings = get_settings()
    profile = get_or_create_profile(db, user)
    cart = (
        db.query(Cart)
        .options(joinedload(Cart.items).joinedload(CartItem.dish).joinedload(Dish.restaurant), joinedload(Cart.restaurant))
        .filter(Cart.user_id == user.id)
        .first()
    )

    if cart is None or not cart.items:
        return {
            "cart_id": cart.id if cart else None,
            "restaurant": None,
            "items": [],
            "item_count": 0,
            "subtotal": 0.0,
            "delivery_fee": 0.0,
            "tax": 0.0,
            "total": 0.0,
            "requires_high_value_confirm": False,
            "guardrail_issues": [],
            "snapshot_hash": compute_cart_snapshot_hash(None, [], 0.0, 0.0, 0.0, 0.0),
        }

    restaurant = cart.restaurant or (cart.items[0].dish.restaurant if cart.items[0].dish else None)
    subtotal = 0.0
    serialized_items: List[Dict[str, Any]] = []
    guardrail_issues: List[str] = []

    if restaurant is None or not restaurant.is_open:
        guardrail_issues.append("The restaurant is currently closed.")

    for item in cart.items:
        dish = item.dish
        unit_price = round(float(dish.price), 2)
        line_total = round(unit_price * item.quantity, 2)
        subtotal += line_total

        eligible, reasons = _check_dish_eligibility(dish, profile)
        if not eligible:
            guardrail_issues.append(f"{dish.name}: {' '.join(reasons)}")

        serialized_items.append(
            {
                "id": item.id,
                "dish_id": dish.id,
                "dish_name": dish.name,
                "price": unit_price,
                "unit_price": unit_price,
                "quantity": item.quantity,
                "line_total": line_total,
                "diet_type": dish.diet_type,
                "is_veg": dish.is_veg,
                "is_jain_friendly": dish.is_jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens or []),
                "image_url": dish.image_url or "",
                "special_instructions": item.special_instructions or "",
                "eligible_for_user": eligible,
                "ineligibility_reasons": reasons,
            }
        )

    subtotal = round(subtotal, 2)
    delivery_fee = round(float(restaurant.delivery_fee), 2) if restaurant else 0.0
    tax = round(subtotal * settings.default_tax_rate, 2)
    total = round(subtotal + delivery_fee + tax, 2)
    requires_high_value = total > float(settings.high_value_confirmation_threshold)
    snapshot_hash = compute_cart_snapshot_hash(
        restaurant.id if restaurant else None,
        serialized_items,
        subtotal,
        delivery_fee,
        tax,
        total,
    )

    return {
        "cart_id": cart.id,
        "restaurant": serialize_restaurant(restaurant) if restaurant else None,
        "items": serialized_items,
        "item_count": sum(i["quantity"] for i in serialized_items),
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "tax": tax,
        "total": total,
        "high_value_threshold": float(settings.high_value_confirmation_threshold),
        "requires_high_value_confirm": requires_high_value,
        "guardrail_issues": guardrail_issues,
        "snapshot_hash": snapshot_hash,
    }


# ---------------------------------------------------------------------------
# Tool 5: preview_order
# ---------------------------------------------------------------------------

def preview_order(
    db: Session,
    user: User,
    delivery_address: Optional[Dict[str, Any]] = None,
    special_instructions: str = "",
) -> Dict[str, Any]:
    """Generate a time-limited confirmation ID bound to the exact validated cart snapshot."""
    settings = get_settings()
    cart_data = view_cart(db, user)
    if not cart_data["items"]:
        raise CommerceError("Your cart is empty. Add items before previewing an order.", status_code=400, code="cart_empty")

    if cart_data["guardrail_issues"]:
        raise CommerceError(
            "Cannot preview order due to safety/availability issues: " + " | ".join(cart_data["guardrail_issues"]),
            status_code=422,
            code="guardrail_violation",
            details={"issues": cart_data["guardrail_issues"]},
        )

    rest = cart_data["restaurant"]
    if rest and not rest["is_open"]:
        raise CommerceError(
            f"'{rest['name']}' is closed and cannot accept orders.",
            status_code=409,
            code="restaurant_closed",
        )
    if rest and float(rest.get("min_order") or 0) > cart_data["subtotal"]:
        raise CommerceError(
            f"Minimum order for '{rest['name']}' is ₹{rest['min_order']:.0f}. Current subtotal is ₹{cart_data['subtotal']:.0f}.",
            status_code=400,
            code="min_order_not_met",
        )

    profile = get_or_create_profile(db, user)
    chosen_address = delivery_address
    if not chosen_address and profile.addresses:
        default_addr = next((a for a in profile.addresses if a.get("is_default")), profile.addresses[0])
        chosen_address = default_addr

    confirmation_code = f"CNF-{secrets.token_urlsafe(12).upper().replace('_', '').replace('-', '')[:12]}"
    expires_at = _utcnow() + timedelta(seconds=settings.order_confirmation_ttl_seconds)

    snapshot_payload = {
        "restaurant": rest,
        "items": cart_data["items"],
        "subtotal": cart_data["subtotal"],
        "delivery_fee": cart_data["delivery_fee"],
        "tax": cart_data["tax"],
        "total": cart_data["total"],
        "delivery_address": chosen_address or {"city": profile.city or "Default Address"},
        "special_instructions": (special_instructions or "").strip()[:500],
    }

    confirmation = OrderConfirmation(
        confirmation_code=confirmation_code,
        user_id=user.id,
        cart_snapshot_hash=cart_data["snapshot_hash"],
        cart_snapshot=snapshot_payload,
        total_amount=cart_data["total"],
        requires_high_value_confirm=cart_data["requires_high_value_confirm"],
        expires_at=expires_at,
    )
    db.add(confirmation)
    db.commit()
    db.refresh(confirmation)

    warnings: List[str] = []
    if cart_data["requires_high_value_confirm"]:
        warnings.append(
            f"High-value order alert: Total ₹{cart_data['total']:.2f} exceeds ₹{settings.high_value_confirmation_threshold:.0f}. Explicit confirmation is required."
        )

    return {
        "confirmation_id": confirmation.confirmation_code,
        "expires_at": _as_utc(confirmation.expires_at).isoformat(),
        "ttl_seconds": settings.order_confirmation_ttl_seconds,
        "restaurant": rest,
        "items": cart_data["items"],
        "subtotal": cart_data["subtotal"],
        "delivery_fee": cart_data["delivery_fee"],
        "tax": cart_data["tax"],
        "total": cart_data["total"],
        "delivery_address": snapshot_payload["delivery_address"],
        "special_instructions": snapshot_payload["special_instructions"],
        "requires_high_value_confirm": cart_data["requires_high_value_confirm"],
        "warnings": warnings,
        "next_step": "Ask the user to explicitly confirm (YES) before calling place_order with this confirmation_id.",
    }


# ---------------------------------------------------------------------------
# Tool 6: place_order
# ---------------------------------------------------------------------------

def serialize_order(order: Order) -> Dict[str, Any]:
    rest = order.restaurant
    return {
        "id": order.id,
        "order_number": order.order_number,
        "user_id": order.user_id,
        "status": order.status,
        "restaurant": serialize_restaurant(rest) if rest else None,
        "subtotal": round(float(order.subtotal), 2),
        "delivery_fee": round(float(order.delivery_fee), 2),
        "tax": round(float(order.tax), 2),
        "total": round(float(order.total), 2),
        "high_value_confirmed": bool(order.high_value_confirmed),
        "delivery_address": order.delivery_address or {},
        "special_instructions": order.special_instructions or "",
        "status_history": list(order.status_history or []),
        "placed_at": _as_utc(order.placed_at).isoformat(),
        "updated_at": _as_utc(order.updated_at).isoformat(),
        "cancelled_at": _as_utc(order.cancelled_at).isoformat() if order.cancelled_at else None,
        "items": [
            {
                "id": item.id,
                "dish_id": item.dish_id,
                "dish_name": item.dish_name,
                "quantity": item.quantity,
                "unit_price": round(float(item.unit_price), 2),
                "line_total": round(float(item.line_total), 2),
                "diet_type": item.diet_type,
                "allergens": list(item.allergens or []),
            }
            for item in order.items
        ],
    }


def place_order(
    db: Session,
    user: User,
    confirmation_id: str,
    user_confirmed: bool = True,
    high_value_confirmed: bool = False,
    delivery_address: Optional[Dict[str, Any]] = None,
    special_instructions: str = "",
) -> Dict[str, Any]:
    """Place an order strictly validating confirmation ID, ownership, expiry, single-use, cart hash, and safety rules."""
    if not user_confirmed:
        raise CommerceError(
            "Order cannot be placed without explicit user confirmation.",
            status_code=400,
            code="user_confirmation_required",
        )

    code = (confirmation_id or "").strip().upper()
    confirmation = (
        db.query(OrderConfirmation)
        .filter(OrderConfirmation.confirmation_code == code)
        .first()
    )
    if confirmation is None:
        raise CommerceError(
            "Invalid confirmation_id. Call preview_order first to generate a valid confirmation.",
            status_code=404,
            code="confirmation_not_found",
        )
    if confirmation.user_id != user.id:
        raise CommerceError(
            "This confirmation_id does not belong to the authenticated user.",
            status_code=403,
            code="confirmation_wrong_user",
        )
    if confirmation.used_at is not None:
        raise CommerceError(
            "This confirmation_id has already been used.",
            status_code=409,
            code="confirmation_already_used",
        )
    now = _utcnow()
    if _as_utc(confirmation.expires_at) < now:
        raise CommerceError(
            "This confirmation_id has expired. Please preview the order again.",
            status_code=410,
            code="confirmation_expired",
        )

    cart_data = view_cart(db, user)
    if not cart_data["items"]:
        raise CommerceError("Cart is empty. Cannot place order.", status_code=400, code="cart_empty")

    if cart_data["snapshot_hash"] != confirmation.cart_snapshot_hash:
        raise CommerceError(
            "Your cart has changed since the order preview. Please run preview_order again.",
            status_code=409,
            code="cart_changed_since_preview",
        )

    if cart_data["guardrail_issues"]:
        raise CommerceError(
            "Order blocked by safety guardrails: " + " | ".join(cart_data["guardrail_issues"]),
            status_code=422,
            code="guardrail_violation",
            details={"issues": cart_data["guardrail_issues"]},
        )

    if confirmation.requires_high_value_confirm and not high_value_confirmed:
        settings = get_settings()
        raise CommerceError(
            f"Order total ₹{cart_data['total']:.2f} exceeds ₹{settings.high_value_confirmation_threshold:.0f}. Explicit high_value_confirmed=true is required.",
            status_code=409,
            code="high_value_confirmation_required",
        )

    rest_id = cart_data["restaurant"]["id"] if cart_data["restaurant"] else None
    if rest_id is None:
        raise CommerceError("Cart has no valid restaurant.", status_code=400, code="invalid_restaurant")
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if restaurant is None or not restaurant.is_open:
        raise CommerceError("Restaurant is closed and cannot accept orders.", status_code=409, code="restaurant_closed")

    order_number = f"TWG-{now.strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"
    final_address = delivery_address or confirmation.cart_snapshot.get("delivery_address") or {}
    final_instructions = (special_instructions or confirmation.cart_snapshot.get("special_instructions") or "").strip()

    order = Order(
        order_number=order_number,
        user_id=user.id,
        restaurant_id=restaurant.id,
        confirmation_id=confirmation.id,
        status="PLACED",
        subtotal=cart_data["subtotal"],
        delivery_fee=cart_data["delivery_fee"],
        tax=cart_data["tax"],
        total=cart_data["total"],
        high_value_confirmed=bool(confirmation.requires_high_value_confirm and high_value_confirmed),
        delivery_address=final_address,
        special_instructions=final_instructions,
        status_history=[
            {
                "status": "PLACED",
                "timestamp": now.isoformat(),
                "note": "Order placed after validated two-step confirmation.",
            }
        ],
        placed_at=now,
        updated_at=now,
    )
    db.add(order)
    db.flush()

    for ci in cart_data["items"]:
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=ci["dish_id"],
                dish_name=ci["dish_name"],
                quantity=ci["quantity"],
                unit_price=ci["unit_price"],
                line_total=ci["line_total"],
                diet_type=ci["diet_type"],
                allergens=ci["allergens"],
            )
        )

    confirmation.used_at = now

    # Clear user's cart atomically
    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    if cart is not None:
        for item in list(cart.items):
            db.delete(item)
        cart.restaurant_id = None
        cart.updated_at = now

    db.commit()
    db.refresh(order)
    order = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.restaurant))
        .filter(Order.id == order.id)
        .first()
    )
    return serialize_order(order)


# ---------------------------------------------------------------------------
# Tool 7: track_order
# ---------------------------------------------------------------------------

def _get_user_order(
    db: Session,
    user: User,
    order_id: Optional[int] = None,
    order_number: Optional[str] = None,
) -> Order:
    q = db.query(Order).options(joinedload(Order.items), joinedload(Order.restaurant)).filter(Order.user_id == user.id)
    if order_id is not None:
        order = q.filter(Order.id == order_id).first()
    elif order_number:
        order = q.filter(func.upper(Order.order_number) == order_number.strip().upper()).first()
    else:
        order = q.order_by(Order.placed_at.desc()).first()
    if order is None:
        raise CommerceError("Order not found for this user.", status_code=404, code="order_not_found")
    return order


def track_order(
    db: Session,
    user: User,
    order_id: Optional[int] = None,
    order_number: Optional[str] = None,
) -> Dict[str, Any]:
    """Track an order belonging to the authenticated user."""
    order = _get_user_order(db, user, order_id=order_id, order_number=order_number)
    data = serialize_order(order)
    if order.status in ORDER_LIFECYCLE:
        idx = ORDER_LIFECYCLE.index(order.status)
        data["lifecycle_steps"] = ORDER_LIFECYCLE
        data["current_step_index"] = idx
        data["eta_mins"] = max(0, (len(ORDER_LIFECYCLE) - 1 - idx) * 8)
    else:
        data["lifecycle_steps"] = ORDER_LIFECYCLE
        data["current_step_index"] = -1
        data["eta_mins"] = 0
    return data


# ---------------------------------------------------------------------------
# Tool 8: cancel_order
# ---------------------------------------------------------------------------

def cancel_order(
    db: Session,
    user: User,
    order_id: Optional[int] = None,
    order_number: Optional[str] = None,
    reason: str = "Cancelled by user",
) -> Dict[str, Any]:
    """Cancel an eligible order belonging to the authenticated user."""
    order = _get_user_order(db, user, order_id=order_id, order_number=order_number)
    if order.status == "CANCELLED":
        raise CommerceError("Order is already cancelled.", status_code=409, code="already_cancelled")
    if order.status not in CANCELLABLE_STATUSES:
        raise CommerceError(
            f"Order cannot be cancelled while in '{order.status}' status.",
            status_code=409,
            code="cannot_cancel",
        )
    now = _utcnow()
    order.status = "CANCELLED"
    order.cancelled_at = now
    order.updated_at = now
    history = list(order.status_history or [])
    history.append({"status": "CANCELLED", "timestamp": now.isoformat(), "note": (reason or "Cancelled by user")[:300]})
    order.status_history = history
    db.commit()
    return track_order(db, user, order_id=order.id)


def advance_order_status(db: Session, user: User, order_id: int) -> Dict[str, Any]:
    """Order-status simulator advancing PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED."""
    order = _get_user_order(db, user, order_id=order_id)
    if order.status == "CANCELLED":
        raise CommerceError("Cannot advance a cancelled order.", status_code=409, code="order_cancelled")
    if order.status == "DELIVERED":
        raise CommerceError("Order is already delivered.", status_code=409, code="already_delivered")

    idx = ORDER_LIFECYCLE.index(order.status) if order.status in ORDER_LIFECYCLE else -1
    next_status = ORDER_LIFECYCLE[min(idx + 1, len(ORDER_LIFECYCLE) - 1)]
    notes = {
        "ACCEPTED": "Restaurant accepted your order.",
        "PREPARING": "Chef is freshly preparing your dishes.",
        "OUT_FOR_DELIVERY": "Delivery partner has picked up your order.",
        "DELIVERED": "Order delivered! Enjoy your meal.",
    }
    now = _utcnow()
    order.status = next_status
    order.updated_at = now
    history = list(order.status_history or [])
    history.append({"status": next_status, "timestamp": now.isoformat(), "note": notes.get(next_status, "")})
    order.status_history = history
    db.commit()
    return track_order(db, user, order_id=order.id)
