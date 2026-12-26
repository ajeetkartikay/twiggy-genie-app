-- Twiggy schema. Every statement is idempotent, so setup can run on every deploy.

CREATE TABLE IF NOT EXISTS restaurants (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  city        text NOT NULL,
  cuisine     text NOT NULL,
  description text NOT NULL,            -- untrusted seller text, see commerce/untrusted.ts
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  rating      double precision NOT NULL,
  open_hours  text NOT NULL,
  is_open     boolean NOT NULL,
  price_band  int NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants (city);

CREATE TABLE IF NOT EXISTS dishes (
  id            text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants (id),
  name          text NOT NULL,
  veg_type      text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level   int NOT NULL,
  allergens     text[] NOT NULL,
  price         int NOT NULL,
  prep_minutes  int NOT NULL,
  rating        double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes (restaurant_id);

CREATE TABLE IF NOT EXISTS users (
  id            text PRIMARY KEY,
  email         text UNIQUE,            -- null for guests and eval users
  name          text NOT NULL,
  password_hash text,
  city          text NOT NULL,
  address       text NOT NULL,
  lat           double precision NOT NULL,
  lng           double precision NOT NULL,
  diet          text NOT NULL CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
  allergens     text[] NOT NULL DEFAULT '{}',
  budget        int,                    -- rupees per order, null means no default
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One table for web sessions, personal MCP tokens and eval tokens.
-- Only the SHA-256 of a token is stored, so a database leak does not leak logins.
CREATE TABLE IF NOT EXISTS tokens (
  token_hash text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('session', 'mcp', 'eval')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS carts (
  id            text PRIMARY KEY,
  user_id       text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ordered')),
  restaurant_id text REFERENCES restaurants (id),
  share_code    text UNIQUE,            -- set when the owner starts a group order
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_cart_per_user ON carts (user_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS cart_items (
  cart_id  text NOT NULL REFERENCES carts (id) ON DELETE CASCADE,
  dish_id  text NOT NULL REFERENCES dishes (id),
  added_by text NOT NULL DEFAULT '',    -- friend's name in a group order, '' for the owner
  quantity int NOT NULL CHECK (quantity > 0),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cart_id, dish_id, added_by)
);

-- A confirmation id is a single-use receipt for one exact cart at one exact total.
CREATE TABLE IF NOT EXISTS confirmations (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cart_id     text NOT NULL REFERENCES carts (id) ON DELETE CASCADE,
  fingerprint text NOT NULL,            -- hash of the cart contents that were previewed
  total       int NOT NULL,
  stage       int NOT NULL DEFAULT 1,   -- 2 means the user was asked again above the limit
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

CREATE TABLE IF NOT EXISTS orders (
  id              text PRIMARY KEY,
  user_id         text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id   text NOT NULL REFERENCES restaurants (id),
  confirmation_id text NOT NULL UNIQUE REFERENCES confirmations (id),
  total           int NOT NULL,
  eta_minutes     int NOT NULL,
  address         text NOT NULL,
  status          text NOT NULL,
  timeline        jsonb NOT NULL,       -- [{status, at}] planned by the simulator
  placed_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  dish_id  text NOT NULL REFERENCES dishes (id),
  name     text NOT NULL,
  price    int NOT NULL,
  quantity int NOT NULL,
  added_by text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items (order_id);

-- Genie's chat, kept on the server so a browser cannot forge a pending confirmation.
CREATE TABLE IF NOT EXISTS conversations (
  user_id text PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  history jsonb NOT NULL DEFAULT '[]',
  state   jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits         int NOT NULL
);

-- Added with the live map: the exact drop-off point, and the road route once it is known.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS drop_lat double precision;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS drop_lng double precision;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS route jsonb;

-- Added with reviews, favourites and delivery notes.
ALTER TABLE carts ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';

-- One review per delivered order, so a restaurant can't be reviewed by someone who never ate there.
CREATE TABLE IF NOT EXISTS reviews (
  order_id      text PRIMARY KEY REFERENCES orders (id) ON DELETE CASCADE,
  user_id       text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants (id),
  food          int NOT NULL CHECK (food BETWEEN 1 AND 5),
  delivery      int CHECK (delivery BETWEEN 1 AND 5),
  tags          text[] NOT NULL DEFAULT '{}',
  comment       text NOT NULL DEFAULT '',   -- untrusted text: shown to people, never sent to a model
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reviews_restaurant ON reviews (restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS favourites (
  user_id       text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, restaurant_id)
);
