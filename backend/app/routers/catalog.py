"""Restaurant and dish catalog routes."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from backend.app.database import get_db
from backend.app.models import Dish, Restaurant, User
from backend.app.security import get_optional_user
from backend.app.services.commerce import (
    CommerceError,
    get_menu,
    get_or_create_profile,
    search_restaurants,
    serialize_dish,
    serialize_restaurant,
)

router = APIRouter(prefix="/api", tags=["Catalog"])


@router.get("/restaurants")
def list_restaurants(
    query: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
    cuisine: Optional[str] = Query(default=None),
    diet: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    max_prep_time: Optional[int] = Query(default=None, gt=0),
    spice_level: Optional[str] = Query(default=None),
    open_only: bool = Query(default=False),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    limit: int = Query(default=120, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    return search_restaurants(
        db=db,
        user=current_user,
        query=query,
        city=city,
        cuisine=cuisine,
        diet=diet,
        max_price=max_price,
        max_prep_time=max_prep_time,
        spice_level=spice_level,
        open_only=open_only,
        min_rating=min_rating,
        limit=limit,
        sanitize_for_ai=False,
    )


@router.get("/restaurants/{restaurant_id}")
def get_restaurant(
    restaurant_id: int,
    db: Session = Depends(get_db),
):
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if rest is None:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    dish_count = db.query(func.count(Dish.id)).filter(Dish.restaurant_id == restaurant_id).scalar() or 0
    return serialize_restaurant(rest, dish_count=dish_count)


@router.get("/restaurants/{restaurant_id}/menu")
def get_restaurant_menu(
    restaurant_id: int,
    query: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    spice_level: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    include_restricted: bool = Query(default=True),
    limit: int = Query(default=150, ge=1, le=300),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    try:
        return get_menu(
            db=db,
            restaurant_id=restaurant_id,
            user=current_user,
            query=query,
            category=category,
            spice_level=spice_level,
            max_price=max_price,
            include_restricted=include_restricted,
            limit=limit,
            sanitize_for_ai=False,
        )
    except CommerceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/dishes")
def list_dishes(
    query: Optional[str] = Query(default=None),
    cuisine: Optional[str] = Query(default=None),
    diet: Optional[str] = Query(default=None),
    spice_level: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    limit: int = Query(default=60, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    profile = get_or_create_profile(db, current_user) if current_user else None
    q = db.query(Dish).options(joinedload(Dish.restaurant))
    if cuisine:
        q = q.filter(func.lower(Dish.cuisine).contains(cuisine.strip().lower()))
    if diet:
        d_norm = diet.strip().lower()
        if d_norm == "jain":
            q = q.filter(Dish.is_jain_friendly.is_(True))
        elif d_norm == "veg":
            q = q.filter(Dish.is_veg.is_(True))
        elif d_norm in ("eggetarian", "nonveg"):
            q = q.filter(func.lower(Dish.diet_type) == d_norm)
    if spice_level:
        q = q.filter(func.lower(Dish.spice_level).contains(spice_level.strip().lower()))
    if max_price is not None:
        q = q.filter(Dish.price <= max_price)
    if query:
        ql = query.strip().lower()
        q = q.filter(
            func.lower(Dish.name).contains(ql) | func.lower(Dish.description).contains(ql)
        )
    dishes = q.order_by(Dish.rating.desc(), Dish.price.asc()).limit(limit).all()
    return {
        "count": len(dishes),
        "dishes": [serialize_dish(d, profile=profile) for d in dishes],
    }


@router.get("/meta/filters")
def get_filter_metadata(db: Session = Depends(get_db)):
    cities = [r[0] for r in db.query(Restaurant.city).distinct().order_by(Restaurant.city).all() if r[0]]
    cuisines_raw = [r[0] for r in db.query(Restaurant.cuisine).distinct().all() if r[0]]
    cuisines = sorted(
        {part.strip() for item in cuisines_raw for part in item.split(",") if part.strip()}
    )
    spice_levels = [r[0] for r in db.query(Dish.spice_level).distinct().order_by(Dish.spice_level).all() if r[0]]
    categories = [r[0] for r in db.query(Dish.category).distinct().order_by(Dish.category).all() if r[0]]
    return {
        "cities": cities,
        "cuisines": cuisines,
        "spice_levels": spice_levels,
        "categories": categories,
        "diets": ["veg", "nonveg", "jain", "eggetarian"],
    }


@router.get("/stats")
def get_platform_stats(db: Session = Depends(get_db)):
    restaurant_count = db.query(func.count(Restaurant.id)).scalar() or 0
    open_restaurants = db.query(func.count(Restaurant.id)).filter(Restaurant.is_open.is_(True)).scalar() or 0
    dish_count = db.query(func.count(Dish.id)).scalar() or 0
    veg_dishes = db.query(func.count(Dish.id)).filter(Dish.is_veg.is_(True)).scalar() or 0
    jain_dishes = db.query(func.count(Dish.id)).filter(Dish.is_jain_friendly.is_(True)).scalar() or 0
    cities = db.query(func.count(func.distinct(Restaurant.city))).scalar() or 0
    return {
        "restaurants": restaurant_count,
        "open_restaurants": open_restaurants,
        "dishes": dish_count,
        "veg_dishes": veg_dishes,
        "jain_dishes": jain_dishes,
        "cities": cities,
        "dataset_loaded": restaurant_count > 0 and dish_count > 0,
    }
