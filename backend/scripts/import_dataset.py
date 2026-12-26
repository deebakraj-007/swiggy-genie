"""Flexible importer for the official Twiggy dataset ZIP (JSON and CSV files).

Does NOT fabricate or replace missing records with synthetic sample data.

Usage:
    python backend/scripts/import_dataset.py --zip data/twiggy_dataset.zip
    python backend/scripts/import_dataset.py --dir data/extracted
    python backend/scripts/import_dataset.py --zip data/twiggy_dataset.zip --reset
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.database import SessionLocal, init_db
from backend.app.guardrails import normalize_allergens, normalize_diet, sanitize_untrusted_text
from backend.app.models import Dish, Restaurant

# Default dish / restaurant placeholder visuals (subtle gradient SVG data URI not needed; clean empty or food keywords)
RESTAURANT_KEYS = (
    "restaurant_id",
    "avg_prep_time",
    "delivery_time",
    "cuisines",
    "cuisine",
    "city",
    "area",
    "is_open",
)
DISH_KEYS = (
    "price",
    "dish_id",
    "item_id",
    "spice_level",
    "allergens",
    "is_veg",
    "is_jain",
    "diet",
)


def _pick(row: Dict[str, Any], *keys: str, default: Any = None) -> Any:
    lower_map = {str(k).strip().lower(): v for k, v in row.items()}
    for k in keys:
        kl = k.lower()
        if kl in lower_map and lower_map[kl] not in (None, ""):
            return lower_map[kl]
    return default


def _to_bool(val: Any, default: bool = False) -> bool:
    if val is None or val == "":
        return default
    if isinstance(val, bool):
        return val
    s = str(val).strip().lower()
    if s in ("true", "1", "yes", "y", "open", "available", "veg", "jain"):
        return True
    if s in ("false", "0", "no", "n", "closed", "unavailable", "nonveg", "non-veg"):
        return False
    return default


def _to_float(val: Any, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        cleaned = str(val).replace("₹", "").replace("INR", "").replace(",", "").strip()
        return float(cleaned)
    except (ValueError, TypeError):
        return default


def _to_int(val: Any, default: int = 25) -> int:
    if val is None or val == "":
        return default
    s = str(val).strip()
    digits = "".join(ch if ch.isdigit() or ch == "." else " " for ch in s).split()
    if digits:
        try:
            nums = [float(x) for x in digits]
            return int(round(sum(nums) / len(nums))) if len(nums) > 1 and "-" in s else int(round(nums[0]))
        except ValueError:
            pass
    return default


def _to_list(val: Any) -> List[str]:
    if val is None or val == "":
        return []
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    if isinstance(val, str):
        s = val.strip()
        if not s or s.lower() in ("none", "null", "[]", "n/a", "nil"):
            return []
        if s.startswith("["):
            try:
                parsed = json.loads(s)
                if isinstance(parsed, list):
                    return [str(x).strip() for x in parsed if str(x).strip()]
            except json.JSONDecodeError:
                pass
        sep = "|" if "|" in s else (";" if ";" in s else ",")
        return [p.strip() for p in s.split(sep) if p.strip()]
    return [str(val).strip()]


def _load_records_from_file(path: Path) -> List[Dict[str, Any]]:
    suffix = path.suffix.lower()
    if suffix == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as f:
            return [dict(r) for r in csv.DictReader(f)]
    if suffix == ".json":
        with path.open("r", encoding="utf-8-sig") as f:
            data = json.load(f)
        if isinstance(data, list):
            return [r for r in data if isinstance(r, dict)]
        if isinstance(data, dict):
            for key in ("restaurants", "dishes", "items", "menu", "data", "records"):
                if isinstance(data.get(key), list):
                    return [r for r in data[key] if isinstance(r, dict)]
            # Dict mapping id -> record
            if data and all(isinstance(v, dict) for v in data.values()):
                out = []
                for k, v in data.items():
                    rec = dict(v)
                    rec.setdefault("id", k)
                    out.append(rec)
                return out
            return [data]
    if suffix == ".jsonl":
        records = []
        with path.open("r", encoding="utf-8-sig") as f:
            for line in f:
                line = line.strip()
                if line:
                    obj = json.loads(line)
                    if isinstance(obj, dict):
                        records.append(obj)
        return records
    return []


def _classify_records(path: Path, records: List[Dict[str, Any]]) -> str:
    """Return 'restaurants', 'dishes', 'combined', or 'unknown'."""
    name = path.name.lower()
    if not records:
        return "unknown"
    sample = records[0]
    keys = {str(k).strip().lower() for k in sample.keys()}

    # Nested menu inside restaurant JSON
    if any(k in keys for k in ("menu", "dishes", "menu_items")) and isinstance(
        sample.get(next(k for k in ("menu", "dishes", "menu_items") if k in keys), None), list
    ):
        return "combined"

    if any(tok in name for tok in ("restaurant", "outlet", "vendor", "store")):
        return "restaurants"
    if any(tok in name for tok in ("dish", "menu", "item", "food", "product")):
        return "dishes"

    if "price" in keys and ("restaurant_id" in keys or "restaurant_name" in keys or "restaurant" in keys):
        return "dishes"
    if ("city" in keys or "address" in keys or "delivery_fee" in keys) and "price" not in keys:
        return "restaurants"
    return "unknown"


def _normalize_spice(raw: Any) -> str:
    s = str(raw or "medium").strip().lower().replace("-", "_").replace(" ", "_")
    if s in ("0", "none", "no_spice"):
        return "mild"
    if s in ("1", "mild", "low"):
        return "mild"
    if s in ("2", "medium", "moderate", "med"):
        return "medium"
    if s in ("3", "spicy", "hot", "high"):
        return "spicy"
    if s in ("4", "5", "extra_spicy", "very_spicy", "fiery", "extreme"):
        return "extra_spicy"
    return s or "medium"


def _derive_diet_fields(row: Dict[str, Any]) -> Tuple[str, bool, bool]:
    raw_diet = _pick(row, "diet_type", "diet", "dietary_type", "food_type", "veg_nonveg")
    raw_is_veg = _pick(row, "is_veg", "veg", "vegetarian")
    raw_is_jain = _pick(row, "is_jain_friendly", "is_jain", "jain_friendly", "jain")
    raw_is_egg = _pick(row, "contains_egg", "is_egg", "eggetarian")

    is_jain = _to_bool(raw_is_jain, default=False)
    is_veg = _to_bool(raw_is_veg, default=True) if raw_is_veg is not None else True

    if raw_diet:
        try:
            diet_type = normalize_diet(str(raw_diet))
        except ValueError:
            rd = str(raw_diet).strip().lower()
            if "jain" in rd:
                diet_type = "jain"
            elif "egg" in rd:
                diet_type = "eggetarian"
            elif "non" in rd:
                diet_type = "nonveg"
            else:
                diet_type = "veg"
    elif is_jain:
        diet_type = "jain"
    elif _to_bool(raw_is_egg, default=False):
        diet_type = "eggetarian"
    elif raw_is_veg is not None:
        diet_type = "veg" if is_veg else "nonveg"
    else:
        diet_type = "veg"

    if diet_type == "jain":
        is_jain = True
        is_veg = True
    elif diet_type == "veg":
        is_veg = True
    elif diet_type in ("nonveg", "eggetarian"):
        is_veg = False

    return diet_type, is_veg, is_jain


def _parse_restaurant(row: Dict[str, Any], idx: int) -> Dict[str, Any]:
    ext_id = str(_pick(row, "external_id", "restaurant_id", "id", "code", default=f"REST-{idx:04d}")).strip()
    name = str(_pick(row, "name", "restaurant_name", "title", default=f"Restaurant {idx}")).strip()
    raw_desc = str(_pick(row, "description", "about", "bio", "summary", "tagline", default="") or "")
    cuisine_raw = _pick(row, "cuisine", "cuisines", "category", "categories", default="Indian")
    cuisine = ", ".join(_to_list(cuisine_raw)) if isinstance(cuisine_raw, list) else str(cuisine_raw)
    city = str(_pick(row, "city", "location", "town", default="Chennai")).strip()
    area = str(_pick(row, "area", "neighborhood", "locality", "zone", default="")).strip()
    address = str(_pick(row, "address", "full_address", "street", default=f"{area}, {city}".strip(", "))).strip()
    rating = max(0.0, min(5.0, _to_float(_pick(row, "rating", "avg_rating", "stars", default=4.0), 4.0)))
    prep_time = _to_int(_pick(row, "avg_prep_time_mins", "avg_prep_time", "prep_time_mins", "prep_time", "delivery_time_mins", "delivery_time", default=30), 30)
    delivery_fee = max(0.0, _to_float(_pick(row, "delivery_fee", "delivery_charge", default=30.0), 30.0))
    min_order = max(0.0, _to_float(_pick(row, "min_order", "minimum_order", "min_order_amount", default=0.0), 0.0))
    open_val = _pick(row, "is_open", "open", "availability", "status", "accepting_orders")
    if isinstance(open_val, str) and open_val.strip().lower() in ("closed", "inactive", "offline", "unavailable"):
        is_open = False
    else:
        is_open = _to_bool(open_val, default=True)
    is_veg_only = _to_bool(_pick(row, "is_veg_only", "veg_only", "pure_veg"), default=False)
    is_jain = _to_bool(_pick(row, "is_jain_available", "jain_available", "jain_friendly", "is_jain"), default=False)
    image_url = str(_pick(row, "image_url", "image", "photo_url", "thumbnail", "banner_url", default="") or "")
    tags = _to_list(_pick(row, "tags", "labels", "highlights"))

    sanitized_check = sanitize_untrusted_text(raw_desc)
    meta = {"injection_flag_on_import": sanitized_check.flagged}
    if _pick(row, "latitude", "lat") is not None:
        meta["lat"] = _pick(row, "latitude", "lat")
    if _pick(row, "longitude", "lng", "lon") is not None:
        meta["lng"] = _pick(row, "longitude", "lng", "lon")

    return {
        "external_id": ext_id,
        "name": name,
        "description": raw_desc,
        "cuisine": cuisine,
        "city": city,
        "area": area,
        "address": address,
        "rating": rating,
        "avg_prep_time_mins": prep_time,
        "delivery_fee": delivery_fee,
        "min_order": min_order,
        "is_open": is_open,
        "is_veg_only": is_veg_only,
        "is_jain_available": is_jain,
        "image_url": image_url,
        "tags": tags,
        "metadata_json": meta,
    }


def _parse_dish(row: Dict[str, Any], idx: int, fallback_rest_ext_id: Optional[str] = None) -> Tuple[Optional[str], Dict[str, Any]]:
    ext_id = str(_pick(row, "external_id", "dish_id", "item_id", "id", "code", default=f"DISH-{idx:05d}")).strip()
    rest_ext_id = _pick(row, "restaurant_external_id", "restaurant_id", "rest_id", "outlet_id", "vendor_id", default=fallback_rest_ext_id)
    rest_ext_id_str = str(rest_ext_id).strip() if rest_ext_id is not None else None
    rest_name = _pick(row, "restaurant_name", "restaurant")

    name = str(_pick(row, "name", "dish_name", "item_name", "title", default=f"Dish {idx}")).strip()
    raw_desc = str(_pick(row, "description", "ingredients", "about", "summary", default="") or "")
    category = str(_pick(row, "category", "section", "course", "group", default="Main Course")).strip()
    cuisine = str(_pick(row, "cuisine", "cuisines", default="")).strip()
    price = max(1.0, _to_float(_pick(row, "price", "cost", "amount", "inr_price", "price_inr", default=150.0), 150.0))
    diet_type, is_veg, is_jain = _derive_diet_fields(row)
    spice_level = _normalize_spice(_pick(row, "spice_level", "spice", "heat_level", "spiciness", default="medium"))
    allergens = normalize_allergens(_to_list(_pick(row, "allergens", "allergen_info", "contains_allergens", "contains")))
    prep_time = _to_int(_pick(row, "prep_time_mins", "prep_time", "preparation_time", "cook_time", default=20), 20)
    rating = max(0.0, min(5.0, _to_float(_pick(row, "rating", "avg_rating", "stars", default=4.1), 4.1)))
    avail_raw = _pick(row, "is_available", "available", "in_stock", "availability", "status")
    if isinstance(avail_raw, str) and avail_raw.strip().lower() in ("unavailable", "out_of_stock", "sold_out", "false", "0"):
        is_available = False
    else:
        is_available = _to_bool(avail_raw, default=True)
    image_url = str(_pick(row, "image_url", "image", "photo_url", "thumbnail", default="") or "")
    tags = _to_list(_pick(row, "tags", "labels", "dietary_tags"))
    sanitized_check = sanitize_untrusted_text(raw_desc)
    meta = {
        "injection_flag_on_import": sanitized_check.flagged,
        "restaurant_name_hint": str(rest_name).strip() if rest_name else None,
    }
    return rest_ext_id_str, {
        "external_id": ext_id,
        "name": name,
        "description": raw_desc,
        "category": category,
        "cuisine": cuisine,
        "price": price,
        "diet_type": diet_type,
        "is_veg": is_veg,
        "is_jain_friendly": is_jain,
        "spice_level": spice_level,
        "allergens": allergens,
        "prep_time_mins": prep_time,
        "rating": rating,
        "is_available": is_available,
        "image_url": image_url,
        "tags": tags,
        "metadata_json": meta,
    }


def import_from_directory(data_dir: Path, reset: bool = False) -> Dict[str, int]:
    init_db()
    files = sorted(
        p for p in data_dir.rglob("*")
        if p.is_file() and p.suffix.lower() in (".json", ".jsonl", ".csv") and "__MACOSX" not in p.parts
    )
    if not files:
        raise FileNotFoundError(f"No JSON/JSONL/CSV dataset files found in {data_dir}")

    restaurant_rows: List[Dict[str, Any]] = []
    dish_rows: List[Tuple[Optional[str], Dict[str, Any]]] = []

    for fpath in files:
        records = _load_records_from_file(fpath)
        if not records:
            continue
        kind = _classify_records(fpath, records)
        print(f"  [scan] {fpath.name}: {len(records)} records -> classified as '{kind}'")

        if kind == "combined":
            for i, rec in enumerate(records, 1):
                rest_data = _parse_restaurant(rec, i)
                restaurant_rows.append(rest_data)
                menu_items = _pick(rec, "menu", "dishes", "menu_items", default=[])
                if isinstance(menu_items, list):
                    for j, m in enumerate(menu_items, 1):
                        if isinstance(m, dict):
                            dish_rows.append(_parse_dish(m, len(dish_rows) + j, fallback_rest_ext_id=rest_data["external_id"]))
        elif kind == "restaurants":
            for i, rec in enumerate(records, 1):
                restaurant_rows.append(_parse_restaurant(rec, i))
        elif kind == "dishes":
            for i, rec in enumerate(records, 1):
                dish_rows.append(_parse_dish(rec, len(dish_rows) + i))

    if not restaurant_rows:
        raise ValueError(
            "Could not detect restaurant records in the provided dataset files. "
            "Ensure filenames or fields clearly identify restaurants and dishes."
        )

    db = SessionLocal()
    try:
        if reset:
            print("  [reset] Clearing existing dishes and restaurants...")
            db.query(Dish).delete()
            db.query(Restaurant).delete()
            db.commit()

        rest_map_ext: Dict[str, Restaurant] = {
            r.external_id: r for r in db.query(Restaurant).all() if r.external_id
        }
        rest_map_name: Dict[str, Restaurant] = {
            r.name.strip().lower(): r for r in db.query(Restaurant).all()
        }

        rest_inserted = 0
        rest_updated = 0
        for rd in restaurant_rows:
            existing = rest_map_ext.get(rd["external_id"])
            if existing is None:
                obj = Restaurant(**rd)
                db.add(obj)
                db.flush()
                rest_map_ext[obj.external_id] = obj
                rest_map_name[obj.name.strip().lower()] = obj
                rest_inserted += 1
            else:
                for k, v in rd.items():
                    setattr(existing, k, v)
                rest_map_name[existing.name.strip().lower()] = existing
                rest_updated += 1
        db.commit()

        existing_dishes = {
            d.external_id: d for d in db.query(Dish).all() if d.external_id
        }
        dish_inserted = 0
        dish_updated = 0
        dish_skipped = 0

        for rest_ext_id, dd in dish_rows:
            rest_obj = rest_map_ext.get(rest_ext_id) if rest_ext_id else None
            if rest_obj is None:
                name_hint = (dd.get("metadata_json") or {}).get("restaurant_name_hint")
                if name_hint:
                    rest_obj = rest_map_name.get(name_hint.strip().lower())
            if rest_obj is None:
                dish_skipped += 1
                continue

            if not dd["cuisine"]:
                dd["cuisine"] = rest_obj.cuisine

            existing = existing_dishes.get(dd["external_id"])
            if existing is None:
                d_obj = Dish(restaurant_id=rest_obj.id, **dd)
                db.add(d_obj)
                existing_dishes[dd["external_id"]] = d_obj
                dish_inserted += 1
            else:
                existing.restaurant_id = rest_obj.id
                for k, v in dd.items():
                    setattr(existing, k, v)
                dish_updated += 1

        # Recompute is_jain_available flag on restaurants from imported dishes
        jain_rest_ids = {
            r[0]
            for r in db.query(Dish.restaurant_id).filter(Dish.is_jain_friendly.is_(True)).distinct().all()
        }
        for rest_obj in rest_map_ext.values():
            if rest_obj.id in jain_rest_ids:
                rest_obj.is_jain_available = True

        db.commit()
        flagged_rest = sum(1 for r in restaurant_rows if r["metadata_json"].get("injection_flag_on_import"))
        flagged_dish = sum(1 for _, d in dish_rows if d["metadata_json"].get("injection_flag_on_import"))

        return {
            "restaurants_inserted": rest_inserted,
            "restaurants_updated": rest_updated,
            "dishes_inserted": dish_inserted,
            "dishes_updated": dish_updated,
            "dishes_skipped": dish_skipped,
            "flagged_injection_restaurants": flagged_rest,
            "flagged_injection_dishes": flagged_dish,
            "total_restaurants_in_db": db.query(Restaurant).count(),
            "total_dishes_in_db": db.query(Dish).count(),
        }
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Import official Twiggy dataset ZIP or folder into DB.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--zip", type=str, help="Path to Twiggy dataset .zip archive")
    group.add_argument("--dir", type=str, help="Path to already-extracted dataset directory")
    parser.add_argument("--reset", action="store_true", help="Clear existing restaurants & dishes before importing")
    args = parser.parse_args()

    if args.zip:
        zip_path = Path(args.zip).expanduser().resolve()
        if not zip_path.exists():
            raise SystemExit(f"Dataset ZIP not found: {zip_path}")
        with tempfile.TemporaryDirectory(prefix="twiggy_import_") as tmp:
            print(f"Extracting {zip_path} ...")
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(tmp)
            summary = import_from_directory(Path(tmp), reset=args.reset)
    else:
        dir_path = Path(args.dir).expanduser().resolve()
        if not dir_path.exists():
            raise SystemExit(f"Dataset directory not found: {dir_path}")
        summary = import_from_directory(dir_path, reset=args.reset)

    print("\n=== Twiggy Dataset Import Complete ===")
    for k, v in summary.items():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
