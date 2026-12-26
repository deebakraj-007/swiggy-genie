# TWIGGY GENIE — AI-Powered Food Ordering Platform

Twiggy Genie is a full-stack AI-powered food ordering platform built with **React + TypeScript + Tailwind CSS**, **FastAPI**, **Supabase PostgreSQL** (with SQLite local dev fallback), **Google Gemini API** (function calling & streaming SSE), and an **official Python MCP Server** (`/mcp`, Streamable HTTP + Bearer auth).

---

## Key Features

- **10 Complete Frontend Pages**: Landing, Login, Register, User Dashboard, Genie AI Chat (with conversation sidebar, streaming bubbles, tool-call indicators, recommendation cards, and live auto-updating cart panel), Restaurant Listing, Restaurant Menu, Shopping Cart, Order Tracking (with interactive lifecycle simulator), and User Profile.
- **Official Python MCP Server (`/mcp`)**: Streamable HTTP transport with mandatory per-user Bearer JWT authentication exposing all **8 typed tools**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Two-Step Confirmation System**: Cryptographic SHA-256 cart snapshot hash, expiry TTL, single-use validation, user-ownership verification, and explicit high-value (> ₹2,000) confirmation.
- **Backend-Enforced Safety Guardrails**: Strict dietary compatibility (`veg`, `jain`, `eggetarian`, `nonveg`), allergen blocking (structured + negation-aware free-text check), closed-restaurant blocking, and prompt-injection sanitization for untrusted restaurant/menu descriptions.
- **Evaluation Endpoint & Harness**: `POST /api/eval/token` + `backend/eval/run_eval.py` running ≥25 of the 40 provided sample intents and reporting real metrics.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Tailwind CSS, Framer Motion, Lucide React, Vite |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.x, Pydantic v2 |
| Database | Supabase PostgreSQL (`DATABASE_URL`) / SQLite local dev fallback |
| AI Agent | Google Gemini API (`google-genai` SDK, function calling, SSE) |
| MCP Server | Official Python MCP SDK (`mcp.server.mcpserver.MCPServer`, Streamable HTTP) |
| Deployment | Vercel (Frontend) + Render (Backend & `/mcp`) |

---

## Project Structure

```text
twiggy-genie/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app + mounted /mcp server
│   │   ├── mcp_server.py        # 8 typed MCP tools + BearerAuthMiddleware
│   │   ├── mcp_standalone.py    # Optional standalone MCP launcher
│   │   ├── config.py            # Environment settings
│   │   ├── database.py          # SQLAlchemy engine & sessions
│   │   ├── models.py            # 11 ORM tables
│   │   ├── schemas.py           # Pydantic v2 contracts
│   │   ├── security.py          # bcrypt + JWT auth helpers
│   │   ├── guardrails.py        # Deterministic safety & injection defense
│   │   ├── services/
│   │   │   ├── commerce.py      # Shared transactional commerce service
│   │   │   └── genie_agent.py   # Gemini streaming agent + tool calling
│   │   └── routers/             # auth, catalog, cart, orders, chat, eval_api
│   ├── eval/run_eval.py         # Intent evaluation runner
│   ├── migrations/001_initial_schema.sql
│   ├── scripts/import_dataset.py # Official Twiggy ZIP importer (no fake data)
│   └── tests/test_twiggy_genie.py
├── frontend/                    # React + TS + Tailwind (10 pages)
├── data/                        # Place official twiggy_dataset.zip & intents.json here
├── .env.example
├── requirements.txt
├── ARCHITECTURE.md
├── render.yaml
└── vercel.json
```

---

## Installation & Setup

### 1. Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

```powershell
Copy-Item .env.example .env
```

Required / key variables:

| Variable | Description |
| --- | --- |
| `JWT_SECRET_KEY` | Strong random secret (32+ chars) for REST & MCP Bearer JWT tokens |
| `DATABASE_URL` | Supabase PostgreSQL URI (`postgresql://...`) or SQLite (`sqlite:///./data/twiggy_genie.db`) |
| `GEMINI_API_KEY` | Google Gemini API key for live Genie AI function calling |
| `GEMINI_MODEL` | Defaults to `gemini-2.5-flash` |
| `GENIE_LOCAL_FALLBACK` | Defaults to `false`. Set `true` only for explicit offline deterministic fallback (`local-fallback` badge shown) |
| `CORS_ORIGINS` | Comma-separated frontend origins |
| `ORDER_CONFIRMATION_TTL_SECONDS` | Defaults to `600` (10 mins) |
| `HIGH_VALUE_CONFIRMATION_THRESHOLD` | Defaults to `2000` (INR) |

For frontend deployment (Vercel), copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_BASE_URL`.

### 2. Backend Setup

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Database Setup (Supabase PostgreSQL)

1. Open your Supabase project → **SQL Editor**.
2. Paste and run `backend/migrations/001_initial_schema.sql`.
3. Set `DATABASE_URL` in `.env` to your Supabase connection string (pooler or direct).
   *(If `DATABASE_URL` is left blank locally, SQLAlchemy initializes a local SQLite database at `data/twiggy_genie.db` automatically.)*

### 4. Import the Official Twiggy Dataset (120 Restaurants / 3,000 Dishes)

Place the official provided Twiggy dataset `.zip` archive in `data/` and run:

```powershell
python backend/scripts/import_dataset.py --zip data/twiggy_dataset.zip --reset
```

Or pass an already-extracted directory of JSON/CSV files:

```powershell
python backend/scripts/import_dataset.py --dir path/to/extracted_dataset --reset
```

> **Note:** No fake or randomly generated restaurant records are inserted automatically.

### 5. Start Backend & MCP Server

The official MCP server is mounted automatically at `/mcp` inside the FastAPI server:

```powershell
.\.venv\Scripts\uvicorn.exe backend.app.main:app --host 0.0.0.0 --port 8000 --reload
```

- Health check: `http://localhost:8000/api/health`
- Swagger API Docs: `http://localhost:8000/docs`
- MCP Streamable HTTP endpoint: `http://localhost:8000/mcp/`

To run MCP standalone on a separate process/port:

```powershell
python -m backend.app.mcp_standalone
```

### 6. Start Frontend

```powershell
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173`.

---

## Obtaining a Test Token (`POST /api/eval/token`)

```powershell
curl -X POST http://localhost:8000/api/eval/token `
  -H "Content-Type: application/json" `
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
```

Response:

```json
{
  "token": "<generated_bearer_token>"
}
```

Supported diets: `veg`, `jain`, `eggetarian`, `nonveg`.

---

## Connecting MCP Inspector

1. Obtain a Bearer token from `POST /api/eval/token` (or login via `/api/auth/login`).
2. Launch MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
3. Configure:
   - **Transport Type**: `Streamable HTTP`
   - **URL**: `http://localhost:8000/mcp/`
   - **Header**: `Authorization: Bearer <your_token>`
4. Click **Connect** → **List Tools** to verify all 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).

---

## Running Automated Tests

```powershell
.\.venv\Scripts\pytest.exe backend/tests/test_twiggy_genie.py -v
```

---

## Running Evaluation (≥25 of 40 Provided Intents)

Place the provided 40-intent file at `data/intents.json` (JSON, JSONL, CSV, or TXT), ensure the real dataset is imported and `GEMINI_API_KEY` is configured in `.env`, start the backend, and run:

```powershell
python backend/eval/run_eval.py --intents data/intents.json --limit 25 --base-url http://localhost:8000
```

Reports (JSON + Markdown) are written to `backend/eval/reports/`.

### Evaluation Results

> **Status: Pending official dataset ZIP, 40-intent evaluation file, and `GEMINI_API_KEY`.**
> No evaluation metrics have been fabricated. After placing the real files and running `run_eval.py`, paste the generated table from `backend/eval/reports/eval_report_*.md` here.

---

## Deployment

- **Backend & MCP (Render)**: Use included `render.yaml`. Configure `DATABASE_URL`, `GEMINI_API_KEY`, `CORS_ORIGINS`, and `MCP_PUBLIC_URL` in Render dashboard.
- **Frontend (Vercel)**: Use included `vercel.json`. Configure `VITE_API_BASE_URL` pointing to your Render service URL.
