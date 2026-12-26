-- ============================================================================
-- Twiggy Genie - Supabase PostgreSQL Initial Schema Migration
-- Run this in Supabase SQL Editor or via psql against DATABASE_URL.
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(160) NOT NULL DEFAULT '',
    phone VARCHAR(32),
    is_eval_user BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE TABLE IF NOT EXISTS user_profiles (
    id SERIAL PRIMARY KEY,
    user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    diet VARCHAR(32) NOT NULL DEFAULT 'nonveg' CHECK (diet IN ('veg', 'nonveg', 'jain', 'eggetarian')),
    allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
    default_budget DOUBLE PRECISION NOT NULL DEFAULT 500.0,
    city VARCHAR(100) NOT NULL DEFAULT '',
    addresses JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurants (
    id SERIAL PRIMARY KEY,
    external_id VARCHAR(120) UNIQUE,
    name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    cuisine VARCHAR(160) NOT NULL DEFAULT '',
    city VARCHAR(100) NOT NULL DEFAULT '',
    area VARCHAR(160) NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    rating DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    avg_prep_time_mins INTEGER NOT NULL DEFAULT 30,
    delivery_fee DOUBLE PRECISION NOT NULL DEFAULT 30.0,
    min_order DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    is_veg_only BOOLEAN NOT NULL DEFAULT FALSE,
    is_jain_available BOOLEAN NOT NULL DEFAULT FALSE,
    image_url TEXT NOT NULL DEFAULT '',
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_restaurants_name ON restaurants (name);
CREATE INDEX IF NOT EXISTS ix_restaurants_cuisine ON restaurants (cuisine);
CREATE INDEX IF NOT EXISTS ix_restaurants_city ON restaurants (city);
CREATE INDEX IF NOT EXISTS ix_restaurants_rating ON restaurants (rating DESC);
CREATE INDEX IF NOT EXISTS ix_restaurants_is_open ON restaurants (is_open);

CREATE TABLE IF NOT EXISTS dishes (
    id SERIAL PRIMARY KEY,
    external_id VARCHAR(120) UNIQUE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category VARCHAR(120) NOT NULL DEFAULT 'Main Course',
    cuisine VARCHAR(120) NOT NULL DEFAULT '',
    price DOUBLE PRECISION NOT NULL,
    diet_type VARCHAR(32) NOT NULL DEFAULT 'veg' CHECK (diet_type IN ('veg', 'nonveg', 'jain', 'eggetarian')),
    is_veg BOOLEAN NOT NULL DEFAULT TRUE,
    is_jain_friendly BOOLEAN NOT NULL DEFAULT FALSE,
    spice_level VARCHAR(32) NOT NULL DEFAULT 'medium',
    allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
    prep_time_mins INTEGER NOT NULL DEFAULT 20,
    rating DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    image_url TEXT NOT NULL DEFAULT '',
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dishes_restaurant_available ON dishes (restaurant_id, is_available);
CREATE INDEX IF NOT EXISTS ix_dishes_diet_price ON dishes (diet_type, price);
CREATE INDEX IF NOT EXISTS ix_dishes_name ON dishes (name);
CREATE INDEX IF NOT EXISTS ix_dishes_spice_level ON dishes (spice_level);
CREATE INDEX IF NOT EXISTS ix_dishes_is_jain_friendly ON dishes (is_jain_friendly);

CREATE TABLE IF NOT EXISTS carts (
    id SERIAL PRIMARY KEY,
    user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
    id SERIAL PRIMARY KEY,
    cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price DOUBLE PRECISION NOT NULL,
    special_instructions TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cart_dish UNIQUE (cart_id, dish_id)
);
CREATE INDEX IF NOT EXISTS ix_cart_items_cart_id ON cart_items (cart_id);

CREATE TABLE IF NOT EXISTS order_confirmations (
    id SERIAL PRIMARY KEY,
    confirmation_code VARCHAR(64) UNIQUE NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cart_snapshot_hash VARCHAR(64) NOT NULL,
    cart_snapshot JSONB NOT NULL,
    total_amount DOUBLE PRECISION NOT NULL,
    requires_high_value_confirm BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_order_confirmations_code ON order_confirmations (confirmation_code);
CREATE INDEX IF NOT EXISTS ix_order_confirmations_user_id ON order_confirmations (user_id);

CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    order_number VARCHAR(48) UNIQUE NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
    confirmation_id INTEGER REFERENCES order_confirmations(id) ON DELETE SET NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PLACED'
        CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
    subtotal DOUBLE PRECISION NOT NULL,
    delivery_fee DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    tax DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    total DOUBLE PRECISION NOT NULL,
    high_value_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_address JSONB NOT NULL DEFAULT '{}'::jsonb,
    special_instructions TEXT NOT NULL DEFAULT '',
    status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cancelled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders (status);

CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    dish_id INTEGER REFERENCES dishes(id) ON DELETE SET NULL,
    dish_name VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price DOUBLE PRECISION NOT NULL,
    line_total DOUBLE PRECISION NOT NULL,
    diet_type VARCHAR(32) NOT NULL DEFAULT 'veg',
    allergens JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS ix_order_items_order_id ON order_items (order_id);

CREATE TABLE IF NOT EXISTS conversations (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL DEFAULT 'New Order Chat',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_conversations_user_id ON conversations (user_id);

CREATE TABLE IF NOT EXISTS messages (
    id SERIAL PRIMARY KEY,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role VARCHAR(24) NOT NULL CHECK (role IN ('user', 'assistant', 'tool', 'system')),
    content TEXT NOT NULL DEFAULT '',
    tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_messages_conversation_id ON messages (conversation_id);
