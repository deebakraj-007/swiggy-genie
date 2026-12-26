# Twiggy Genie — Architecture Overview

Twiggy Genie follows a **single-source-of-truth commerce architecture** where every interface — the React web application, the FastAPI REST API, the Gemini AI agent, and the official Python MCP server — delegates all business logic and safety enforcement to `backend/app/services/commerce.py` and `backend/app/guardrails.py`.

## High-Level Component Diagram

```mermaid
flowchart LR
    U["User (Web Browser)"] --> FE["React + TypeScript + Tailwind<br/>(Vercel)"]
    FE -->|REST + SSE /api/chat| API["FastAPI Backend<br/>(Render)"]
    I["MCP Inspector / Eval Client"] -->|Streamable HTTP + Bearer JWT /mcp| MCP["Official Python MCP Server<br/>(mcp.server.mcpserver)"]
    API --> MCP
    API --> AGENT["Gemini AI Agent<br/>(google-genai Function Calling)"]
    AGENT --> COM["Unified Commerce Service<br/>& Safety Guardrails"]
    MCP --> COM
    API --> COM
    COM --> DB["Supabase PostgreSQL<br/>(SQLite local dev fallback)"]
```

## Two-Step Order Confirmation Sequence

```mermaid
sequenceDiagram
    participant User
    participant Agent as Genie AI / Client
    participant Backend as Commerce Service
    participant DB as PostgreSQL

    User->>Agent: "Place my order"
    Agent->>Backend: preview_order()
    Backend->>DB: Validate diet, allergens, open status & cart
    Backend->>DB: Save OrderConfirmation (code, SHA-256 hash, TTL)
    Backend-->>Agent: confirmation_id, total, high_value warning
    Agent-->>User: Display preview & ask for YES
    User->>Agent: "YES, place the order"
    Agent->>Backend: place_order(confirmation_id, user_confirmed=true)
    Backend->>DB: Verify exists, owner, unused, unexpired, unchanged hash, >₹2000 confirm
    Backend->>DB: Create Order + OrderItems, mark confirmation used, clear Cart
    Backend-->>Agent: Order confirmed (PLACED)
```

## Key Security & Safety Layers

1. **Authentication & User Isolation**
   - Passwords hashed with `bcrypt`.
   - Signed JWT Bearer tokens (`PyJWT`) shared across REST API and `/mcp`.
   - Every cart, confirmation, order, and conversation query is strictly scoped to `user_id`.
   - `POST /api/eval/token` creates an isolated evaluation user per request with the requested `diet`, `allergens`, `city`, and `budget`.

2. **Deterministic Backend Guardrails (`backend/app/guardrails.py`)**
   - Dietary strictness matrix: `jain` > `veg` > `eggetarian` > `nonveg`.
   - Allergen matching across both structured `allergens[]` and negation-aware text scanning (`peanut-free` allowed; `groundnut chutney` blocked).
   - Closed restaurants and unavailable dishes blocked at cart add, preview, and placement.
   - Untrusted text sanitizer detects and neutralizes prompt-injection directives in restaurant/menu descriptions and wraps AI tool output as `untrusted_catalog_data`.
   - Explicit `high_value_confirmed=true` required when order total exceeds ₹2,000.

3. **Database Schema (11 Tables)**
   - `users`, `user_profiles`
   - `restaurants`, `dishes`
   - `carts`, `cart_items`
   - `order_confirmations`
   - `orders`, `order_items`
   - `conversations`, `messages`
   - SQL migration at `backend/migrations/001_initial_schema.sql`.
