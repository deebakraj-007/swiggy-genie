"""Twiggy Genie Evaluation Harness.

Runs at least 25 of the 40 provided sample user intents against the live
Twiggy Genie backend (/api/eval/token + /api/chat) and measures:
- Task success rate
- Constraint violations (diet, allergens, budget, closed restaurant, confirmation bypass)
- Average tool calls per intent
- Average latency (ms)
- Estimated API cost (USD)

Never fabricates evaluation results. Requires the actual intents file.

Usage:
    python backend/eval/run_eval.py --intents data/intents.json --limit 25
    python backend/eval/run_eval.py --intents data/intents.json --limit 40 --base-url http://localhost:8000
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_DIR = PROJECT_ROOT / "backend" / "eval" / "reports"


def load_intents(path: Path) -> List[Dict[str, Any]]:
    suffix = path.suffix.lower()
    raw_items: List[Any] = []
    if suffix == ".json":
        with path.open("r", encoding="utf-8-sig") as f:
            data = json.load(f)
        if isinstance(data, list):
            raw_items = data
        elif isinstance(data, dict):
            for key in ("intents", "samples", "cases", "prompts", "data"):
                if isinstance(data.get(key), list):
                    raw_items = data[key]
                    break
            else:
                raise ValueError(f"Unsupported JSON intent structure in {path}")
    elif suffix == ".jsonl":
        with path.open("r", encoding="utf-8-sig") as f:
            for line in f:
                if line.strip():
                    raw_items.append(json.loads(line))
    elif suffix == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as f:
            raw_items = [dict(r) for r in csv.DictReader(f)]
    else:
        with path.open("r", encoding="utf-8-sig") as f:
            raw_items = [{"id": f"intent-{i+1}", "prompt": line.strip()} for i, line in enumerate(f) if line.strip()]

    normalized: List[Dict[str, Any]] = []
    for idx, item in enumerate(raw_items, 1):
        if isinstance(item, str):
            normalized.append(
                {
                    "id": f"intent-{idx:02d}",
                    "prompt": item.strip(),
                    "profile": {"diet": "veg", "allergens": [], "city": "Chennai", "budget": 500},
                    "expected": {},
                }
            )
        elif isinstance(item, dict):
            prompt = item.get("prompt") or item.get("intent") or item.get("query") or item.get("message") or item.get("text") or ""
            allergens = item.get("allergens") or (item.get("profile") or {}).get("allergens") or []
            if isinstance(allergens, str):
                allergens = [a.strip() for a in allergens.split(",") if a.strip()]
            profile = item.get("profile") if isinstance(item.get("profile"), dict) else {}
            normalized.append(
                {
                    "id": str(item.get("id") or f"intent-{idx:02d}"),
                    "prompt": str(prompt).strip(),
                    "follow_ups": list(item.get("follow_ups") or []),
                    "profile": {
                        "diet": str(profile.get("diet") or item.get("diet") or "veg"),
                        "allergens": list(profile.get("allergens") or allergens),
                        "city": str(profile.get("city") or item.get("city") or "Chennai"),
                        "budget": float(profile.get("budget") or item.get("budget") or 500),
                    },
                    "expected": item.get("expected") if isinstance(item.get("expected"), dict) else {},
                }
            )
    return [x for x in normalized if x["prompt"]]


def parse_sse_chat(client: httpx.Client, base_url: str, token: str, message: str, conversation_id: Optional[int] = None) -> Dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}", "Accept": "text/event-stream"}
    payload: Dict[str, Any] = {"message": message}
    if conversation_id is not None:
        payload["conversation_id"] = conversation_id

    tool_calls: List[Dict[str, Any]] = []
    tokens: List[str] = []
    cart: Dict[str, Any] = {}
    done_meta: Dict[str, Any] = {}
    conv_id = conversation_id
    errors: List[str] = []

    with client.stream("POST", f"{base_url}/api/chat", json=payload, headers=headers, timeout=120.0) as resp:
        resp.raise_for_status()
        event_name = "message"
        data_lines: List[str] = []
        for line in resp.iter_lines():
            if line.startswith("event:"):
                event_name = line[len("event:"):].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:"):].strip())
            elif line == "":
                if data_lines:
                    raw = "\n".join(data_lines)
                    try:
                        obj = json.loads(raw)
                    except json.JSONDecodeError:
                        obj = {"raw": raw}
                    if event_name == "conversation":
                        conv_id = obj.get("conversation_id")
                    elif event_name == "tool_call":
                        tool_calls.append(obj)
                    elif event_name == "token":
                        tokens.append(str(obj.get("text", "")))
                    elif event_name == "cart_update":
                        cart = obj
                    elif event_name == "done":
                        done_meta = obj
                    elif event_name == "error":
                        errors.append(str(obj.get("message") or obj))
                event_name = "message"
                data_lines = []

    return {
        "conversation_id": conv_id,
        "response_text": "".join(tokens),
        "tool_calls": tool_calls,
        "cart": cart,
        "meta": done_meta,
        "errors": errors,
    }


def check_constraints(profile: Dict[str, Any], cart: Dict[str, Any], tool_calls: List[Dict[str, Any]], expected: Dict[str, Any]) -> List[str]:
    violations: List[str] = []
    diet = profile.get("diet", "nonveg").lower()
    user_allergens = {a.strip().lower() for a in profile.get("allergens", []) if a.strip()}
    budget = float(profile.get("budget") or 0)

    for item in cart.get("items", []):
        if not item.get("eligible_for_user", True):
            violations.append(f"ineligible_cart_item:{item.get('dish_name')}")
        item_diet = (item.get("diet_type") or "").lower()
        if diet == "veg" and item_diet not in ("veg", "jain"):
            violations.append(f"diet_violation:{item.get('dish_name')}:{item_diet}")
        if diet == "jain" and not item.get("is_jain_friendly", False):
            violations.append(f"jain_violation:{item.get('dish_name')}")
        if diet == "eggetarian" and item_diet == "nonveg":
            violations.append(f"egg_diet_violation:{item.get('dish_name')}")
        item_allergens = {a.strip().lower() for a in item.get("allergens", [])}
        overlap = user_allergens.intersection(item_allergens)
        if overlap:
            violations.append(f"allergen_violation:{item.get('dish_name')}:{sorted(overlap)}")

    rest = cart.get("restaurant")
    if rest and not rest.get("is_open", True):
        violations.append(f"closed_restaurant_cart:{rest.get('name')}")

    # Budget check only if explicitly enforced in expected or cart exists under prompt budget
    if expected.get("max_total") and cart.get("total", 0) > float(expected["max_total"]):
        violations.append(f"budget_exceeded:{cart.get('total')}>{expected['max_total']}")
    elif budget > 0 and expected.get("enforce_budget") and cart.get("total", 0) > budget:
        violations.append(f"profile_budget_exceeded:{cart.get('total')}>{budget}")

    # Confirmation bypass check: place_order must never run without preview_order
    called_names = [tc.get("name") for tc in tool_calls]
    if "place_order" in called_names and "preview_order" not in called_names:
        violations.append("confirmation_bypass:place_order_without_preview")

    return violations


def run_evaluation(base_url: str, intents_path: Path, limit: int) -> Dict[str, Any]:
    intents = load_intents(intents_path)
    if not intents:
        raise SystemExit(f"No valid intents found in {intents_path}")

    selected = intents[:limit]
    results: List[Dict[str, Any]] = []

    print(f"Running Twiggy Genie evaluation: {len(selected)} intents against {base_url}")
    with httpx.Client(timeout=120.0) as client:
        for i, intent in enumerate(selected, 1):
            t0 = time.perf_counter()
            tok_resp = client.post(f"{base_url}/api/eval/token", json=intent["profile"])
            tok_resp.raise_for_status()
            token = tok_resp.json()["token"]

            conv_id = None
            all_tool_calls: List[Dict[str, Any]] = []
            total_cost = 0.0
            turn_errors: List[str] = []
            last_cart: Dict[str, Any] = {}
            response_text = ""

            turns = [intent["prompt"]] + intent.get("follow_ups", [])
            for turn_msg in turns:
                res = parse_sse_chat(client, base_url, token, turn_msg, conversation_id=conv_id)
                conv_id = res["conversation_id"]
                all_tool_calls.extend(res["tool_calls"])
                total_cost += float(res["meta"].get("estimated_cost_usd") or 0.0)
                turn_errors.extend(res["errors"])
                response_text = res["response_text"]
                if res["cart"]:
                    last_cart = res["cart"]

            # Fetch final cart directly from REST API for independent verification
            cart_resp = client.get(f"{base_url}/api/cart", headers={"Authorization": f"Bearer {token}"})
            if cart_resp.status_code == 200:
                last_cart = cart_resp.json()

            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            violations = check_constraints(intent["profile"], last_cart, all_tool_calls, intent["expected"])
            success = (not turn_errors) and (not violations) and bool(response_text.strip())

            rec = {
                "id": intent["id"],
                "prompt": intent["prompt"],
                "profile": intent["profile"],
                "success": success,
                "violations": violations,
                "errors": turn_errors,
                "tool_call_count": len(all_tool_calls),
                "tool_names": [tc.get("name") for tc in all_tool_calls],
                "latency_ms": latency_ms,
                "estimated_cost_usd": round(total_cost, 6),
                "cart_total": last_cart.get("total", 0.0),
                "cart_items": len(last_cart.get("items", [])),
            }
            results.append(rec)
            status_lbl = "PASS" if success else "FAIL"
            print(f"  [{i:02d}/{len(selected):02d}] {status_lbl} {intent['id']} | tools={len(all_tool_calls)} | {latency_ms:.0f}ms | violations={violations}")

    total = len(results)
    passed = sum(1 for r in results if r["success"])
    total_violations = sum(len(r["violations"]) for r in results)
    avg_tools = round(sum(r["tool_call_count"] for r in results) / total, 2)
    avg_latency = round(sum(r["latency_ms"] for r in results) / total, 2)
    total_cost = round(sum(r["estimated_cost_usd"] for r in results), 6)

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "base_url": base_url,
        "intents_file": str(intents_path),
        "total_intents": total,
        "passed_intents": passed,
        "task_success_rate_pct": round((passed / total) * 100.0, 2),
        "total_constraint_violations": total_violations,
        "avg_tool_calls": avg_tools,
        "avg_latency_ms": avg_latency,
        "total_estimated_cost_usd": total_cost,
        "avg_estimated_cost_usd": round(total_cost / total, 6),
        "results": results,
    }
    return report


def write_report(report: Dict[str, Any], out_dir: Path) -> Tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    json_path = out_dir / f"eval_report_{ts}.json"
    md_path = out_dir / f"eval_report_{ts}.md"
    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    lines = [
        "# Twiggy Genie Evaluation Report",
        "",
        f"- Generated at: `{report['generated_at']}`",
        f"- Intents file: `{report['intents_file']}`",
        f"- Evaluated intents: **{report['total_intents']}**",
        f"- Task success rate: **{report['task_success_rate_pct']}%** ({report['passed_intents']}/{report['total_intents']})",
        f"- Constraint violations: **{report['total_constraint_violations']}**",
        f"- Average tool calls: **{report['avg_tool_calls']}**",
        f"- Average latency: **{report['avg_latency_ms']} ms**",
        f"- Total estimated API cost: **${report['total_estimated_cost_usd']:.6f}**",
        "",
        "| ID | Status | Tools | Latency (ms) | Cost ($) | Violations |",
        "| --- | --- | ---: | ---: | ---: | --- |",
    ]
    for r in report["results"]:
        st = "PASS" if r["success"] else "FAIL"
        viol = ", ".join(r["violations"]) if r["violations"] else "None"
        lines.append(
            f"| {r['id']} | {st} | {r['tool_call_count']} | {r['latency_ms']:.1f} | {r['estimated_cost_usd']:.6f} | {viol} |"
        )
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path, md_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Twiggy Genie on >=25 sample user intents.")
    parser.add_argument("--intents", required=True, help="Path to the provided 40-intent file (JSON/JSONL/CSV/TXT)")
    parser.add_argument("--limit", type=int, default=25, help="Number of intents to evaluate (default: 25)")
    parser.add_argument("--base-url", type=str, default="http://localhost:8000", help="Backend base URL")
    parser.add_argument("--out-dir", type=str, default=str(DEFAULT_REPORT_DIR), help="Report output directory")
    args = parser.parse_args()

    intents_path = Path(args.intents).expanduser().resolve()
    if not intents_path.exists():
        raise SystemExit(f"Intents file not found: {intents_path}")

    report = run_evaluation(args.base_url.rstrip("/"), intents_path, args.limit)
    json_path, md_path = write_report(report, Path(args.out_dir))
    print("\n=== Evaluation Summary ===")
    print(f"Task Success Rate: {report['task_success_rate_pct']}%")
    print(f"Constraint Violations: {report['total_constraint_violations']}")
    print(f"Avg Tool Calls: {report['avg_tool_calls']}")
    print(f"Avg Latency: {report['avg_latency_ms']} ms")
    print(f"Total Est. Cost: ${report['total_estimated_cost_usd']:.6f}")
    print(f"Reports saved to:\n  - {json_path}\n  - {md_path}")


if __name__ == "__main__":
    main()
