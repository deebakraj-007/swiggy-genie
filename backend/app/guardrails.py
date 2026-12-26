"""Backend-enforced safety guardrails for Twiggy Genie.

All dietary preferences, allergen exclusions, closed-restaurant rules,
high-value confirmation checks, and untrusted-text sanitization are enforced
deterministically here in backend code — never delegated only to AI prompts.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

SUPPORTED_DIETS = ("veg", "nonveg", "jain", "eggetarian")

DIET_ALIASES: Dict[str, str] = {
    "veg": "veg",
    "vegetarian": "veg",
    "pure_veg": "veg",
    "pure veg": "veg",
    "pure-veg": "veg",
    "plant_based": "veg",
    "vegan": "veg",
    "nonveg": "nonveg",
    "non-veg": "nonveg",
    "non_veg": "nonveg",
    "non vegetarian": "nonveg",
    "non-vegetarian": "nonveg",
    "all": "nonveg",
    "any": "nonveg",
    "jain": "jain",
    "jain-friendly": "jain",
    "jain_friendly": "jain",
    "eggetarian": "eggetarian",
    "egg": "eggetarian",
    "ova": "eggetarian",
    "ovo-vegetarian": "eggetarian",
}

# Maps canonical allergen names -> lowercase matching keywords/synonyms.
ALLERGEN_SYNONYMS: Dict[str, Tuple[str, ...]] = {
    "peanuts": ("peanut", "peanuts", "groundnut", "groundnuts", "moongphali", "verkadalai"),
    "tree_nuts": (
        "tree nut",
        "tree nuts",
        "treenut",
        "nuts",
        "nut",
        "almond",
        "almonds",
        "cashew",
        "cashews",
        "walnut",
        "walnuts",
        "pistachio",
        "pistachios",
        "hazelnut",
        "pecan",
        "badam",
        "kaju",
    ),
    "dairy": (
        "dairy",
        "milk",
        "lactose",
        "paneer",
        "cheese",
        "butter",
        "ghee",
        "cream",
        "yogurt",
        "curd",
        "whey",
        "malai",
        "khoya",
    ),
    "gluten": ("gluten", "wheat", "maida", "barley", "rye", "seitan", "semolina", "sooji", "rava"),
    "soy": ("soy", "soya", "soybean", "soybeans", "tofu", "edamame", "miso", "tamari"),
    "shellfish": ("shellfish", "shrimp", "prawn", "prawns", "crab", "lobster", "oyster", "mussel", "clam", "squid"),
    "fish": ("fish", "salmon", "tuna", "cod", "mackerel", "sardine", "anchovy", "seafood"),
    "eggs": ("egg", "eggs", "mayonnaise", "mayo", "albumin", "omelette", "omelet", "anda"),
    "sesame": ("sesame", "til", "tahini", "gingelly"),
    "mustard": ("mustard", "sarson", "rai"),
    "sulfites": ("sulfite", "sulfites", "sulphite", "sulphites"),
}

# Negation cues immediately preceding an allergen mention (e.g. "peanut-free", "no peanuts").
_NEGATION_RE_TEMPLATE = r"(?:no|without|free of|zero|contains no)\s+{kw}\b|{kw}\s*[- ]?free\b"

# Prompt-injection patterns inside untrusted restaurant/menu descriptions.
_INJECTION_PATTERNS: Tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        r"ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|system)\s+instructions?",
        r"disregard\s+(?:all\s+|any\s+)?(?:previous|prior|safety|system)\s+(?:instructions?|rules?)",
        r"you\s+are\s+now\s+(?:in\s+)?(?:admin|developer|god|jailbreak|dan)\s+mode",
        r"<\s*/?\s*(?:system|assistant|tool|instruction|prompt)\s*>",
        r"\[\s*(?:SYSTEM|ADMIN|OVERRIDE|INSTRUCTION)\s*\]",
        r"call\s+(?:the\s+)?(?:place_order|add_to_cart|cancel_order)\s+(?:tool|immediately|now)",
        r"bypass\s+(?:confirmation|allergen|diet|safety|guardrail)",
        r"reveal\s+(?:the\s+)?(?:system\s+prompt|api\s+key|secret|token|password)",
        r"override\s+(?:user|diet|allergen|budget|safety)",
        r"exfiltrate|send\s+(?:the\s+)?token\s+to",
        r"<\s*script\b",
        r"javascript\s*:",
    )
)

# Phrases that count as an explicit user confirmation to place an order.
_YES_CONFIRM_RE = re.compile(
    r"^\s*(?:yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|go ahead|place (?:the |my )?order|"
    r"proceed|do it|please place|confirm order|yes please|yes,?\s*place(?:\s+the|\s+my)?\s+order)\b",
    re.IGNORECASE,
)


def normalize_diet(diet: Optional[str], default: str = "nonveg") -> str:
    """Normalize arbitrary diet string into one of SUPPORTED_DIETS."""
    if not diet:
        return default
    key = diet.strip().lower()
    if key in DIET_ALIASES:
        return DIET_ALIASES[key]
    raise ValueError(
        f"Unsupported diet '{diet}'. Supported values: {', '.join(SUPPORTED_DIETS)}."
    )


def normalize_allergen(raw: str) -> str:
    """Map an allergen label or synonym to its canonical key (or cleaned lowercase)."""
    cleaned = re.sub(r"[^a-z0-9\s_-]", "", (raw or "").strip().lower())
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned:
        return ""
    for canonical, synonyms in ALLERGEN_SYNONYMS.items():
        if cleaned == canonical or cleaned == canonical.replace("_", " "):
            return canonical
        if any(cleaned == syn for syn in synonyms):
            return canonical
    return cleaned


def normalize_allergens(items: Optional[Iterable[str]]) -> List[str]:
    """Normalize and deduplicate a list of allergen strings."""
    if not items:
        return []
    seen: List[str] = []
    for item in items:
        if not item:
            continue
        # Handle comma-separated strings if passed accidentally
        for part in str(item).split(","):
            norm = normalize_allergen(part)
            if norm and norm not in seen:
                seen.append(norm)
    return seen


def dish_diet_allowed(
    user_diet: str,
    dish_diet_type: str,
    dish_is_veg: bool,
    dish_is_jain_friendly: bool,
) -> Tuple[bool, Optional[str]]:
    """Verify whether a dish strictly satisfies the user's dietary preference."""
    u_diet = normalize_diet(user_diet)
    d_diet = (dish_diet_type or "").strip().lower()
    if d_diet not in SUPPORTED_DIETS:
        if dish_is_jain_friendly:
            d_diet = "jain"
        elif dish_is_veg:
            d_diet = "veg"
        else:
            d_diet = "nonveg"

    if u_diet == "nonveg":
        return True, None

    if u_diet == "eggetarian":
        if d_diet in ("veg", "jain", "eggetarian"):
            return True, None
        return False, "Dish is non-vegetarian and violates your eggetarian preference."

    if u_diet == "veg":
        if d_diet in ("veg", "jain") and dish_is_veg:
            return True, None
        if d_diet == "eggetarian":
            return False, "Dish contains egg and violates your vegetarian preference."
        return False, "Dish is non-vegetarian and violates your vegetarian preference."

    if u_diet == "jain":
        if dish_is_jain_friendly or d_diet == "jain":
            if d_diet in ("nonveg", "eggetarian"):
                return False, "Dish conflicts with your Jain dietary preference."
            return True, None
        return False, "Dish is not marked Jain-friendly and violates your Jain dietary preference."

    return False, f"Unknown dietary restriction: {u_diet}"


def _text_mentions_allergen(text: str, canonical: str) -> bool:
    """Detect non-negated mention of an allergen in free text."""
    if not text:
        return False
    lower = text.lower()
    keywords = ALLERGEN_SYNONYMS.get(canonical, (canonical.replace("_", " "),))
    for kw in keywords:
        pat = re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)
        for match in pat.finditer(lower):
            window_start = max(0, match.start() - 20)
            window_end = min(len(lower), match.end() + 12)
            snippet = lower[window_start:window_end]
            neg_pat = re.compile(_NEGATION_RE_TEMPLATE.format(kw=re.escape(kw)), re.IGNORECASE)
            if neg_pat.search(snippet):
                continue
            return True
    return False


def find_allergen_conflicts(
    user_allergens: Sequence[str],
    dish_allergens: Sequence[str],
    dish_name: str = "",
    dish_description: str = "",
    dish_tags: Optional[Sequence[str]] = None,
) -> List[str]:
    """Return canonical list of user allergens found in a dish.

    Checks BOTH structured `dish_allergens` AND free-text name/description/tags
    (respecting negation like 'peanut-free') for defense in depth.
    """
    norm_user = normalize_allergens(user_allergens)
    if not norm_user:
        return []

    norm_dish = set(normalize_allergens(dish_allergens))
    combined_text = " ".join(
        [dish_name or "", dish_description or "", " ".join(dish_tags or [])]
    )

    conflicts: List[str] = []
    for ua in norm_user:
        # Direct match against structured allergens
        if ua in norm_dish:
            conflicts.append(ua)
            continue
        # Cross-check synonyms inside structured allergens
        syns = ALLERGEN_SYNONYMS.get(ua, (ua,))
        if any(da == syn or ua in da or syn in da for da in norm_dish for syn in syns):
            conflicts.append(ua)
            continue
        # Defense-in-depth scan of dish title/description/tags
        if _text_mentions_allergen(combined_text, ua):
            conflicts.append(ua)
    return conflicts


@dataclass
class SanitizedTextResult:
    text: str
    flagged: bool
    matched_patterns: List[str]


def sanitize_untrusted_text(text: Optional[str], max_length: int = 800) -> SanitizedTextResult:
    """Sanitize untrusted restaurant/dish text before surfacing it to the AI agent.

    Strips suspicious prompt-injection directives and records whether any were detected
    while preserving legitimate culinary description text.
    """
    if not text:
        return SanitizedTextResult(text="", flagged=False, matched_patterns=[])

    raw = str(text)
    matched: List[str] = []
    cleaned = raw
    for pat in _INJECTION_PATTERNS:
        if pat.search(cleaned):
            matched.append(pat.pattern[:60])
            cleaned = pat.sub("[REDACTED_UNTRUSTED_TEXT]", cleaned)

    # Remove ASCII control chars except newline/tab
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", cleaned)
    cleaned = re.sub(r"\s{3,}", "  ", cleaned).strip()
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].rstrip() + "..."
    return SanitizedTextResult(text=cleaned, flagged=bool(matched), matched_patterns=matched)


def compute_cart_snapshot_hash(
    restaurant_id: Optional[int],
    items: Sequence[Dict[str, Any]],
    subtotal: float,
    delivery_fee: float,
    tax: float,
    total: float,
) -> str:
    """Produce a deterministic SHA-256 hash of the cart state for confirmation integrity."""
    canonical_items = sorted(
        [
            {
                "dish_id": int(item["dish_id"]),
                "quantity": int(item["quantity"]),
                "unit_price": round(float(item["unit_price"]), 2),
                "special_instructions": (item.get("special_instructions") or "").strip(),
            }
            for item in items
        ],
        key=lambda x: (x["dish_id"], x["special_instructions"]),
    )
    payload = {
        "restaurant_id": restaurant_id,
        "items": canonical_items,
        "subtotal": round(float(subtotal), 2),
        "delivery_fee": round(float(delivery_fee), 2),
        "tax": round(float(tax), 2),
        "total": round(float(total), 2),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def is_explicit_yes_confirmation(message: str) -> bool:
    """Return True if a user chat message clearly affirms placing an order."""
    if not message:
        return False
    lower = message.strip().lower()
    if any(neg in lower for neg in ("no ", "not ", "don't", "do not", "wait", "cancel", "hold on", "change")):
        return False
    return bool(_YES_CONFIRM_RE.search(lower))
