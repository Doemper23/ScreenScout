-- ScreenScout PostgreSQL schema (MVP, multi-city ready)
CREATE TABLE city (
  id          serial PRIMARY KEY,
  slug        text UNIQUE NOT NULL,          -- 'budapest'
  country     char(2) NOT NULL,              -- 'HU'
  timezone    text NOT NULL DEFAULT 'Europe/Budapest',
  default_locale text NOT NULL DEFAULT 'hu'
);

CREATE TABLE cinema (
  id          serial PRIMARY KEY,
  city_id     int NOT NULL REFERENCES city(id),
  slug        text UNIQUE NOT NULL,
  name        text NOT NULL,
  chain       text,                          -- 'cinema-city', 'art-mozi', NULL
  kind        text NOT NULL CHECK (kind IN ('multiplex','art')),
  district    text,                          -- 'VI.'
  address     text,
  lat         double precision,
  lng         double precision,
  halls       int,
  tech        text[] NOT NULL DEFAULT '{}',  -- {'IMAX','Atmos','35mm'}
  concession_note text,
  discount_days jsonb NOT NULL DEFAULT '[]', -- [{"dow":2,"pct":20,"label":"Kedd"}]
  website     text,
  scraper_key text                           -- adapter id in backend/src/scrapers
);

CREATE TABLE film (
  id          serial PRIMARY KEY,
  tmdb_id     int UNIQUE,
  original_title text NOT NULL,
  year        int,
  runtime_min int,
  titles      jsonb NOT NULL DEFAULT '{}',   -- {"hu":"…","en":"…"}
  overview    jsonb NOT NULL DEFAULT '{}',
  release_date date
);

CREATE TABLE film_alias (                    -- raw cinema titles that resolved to a film
  raw_title   text PRIMARY KEY,
  film_id     int NOT NULL REFERENCES film(id),
  confidence  real NOT NULL,
  reviewed    boolean NOT NULL DEFAULT false -- low confidence -> manual review queue
);

CREATE TABLE showtime (
  id          bigserial PRIMARY KEY,
  cinema_id   int NOT NULL REFERENCES cinema(id),
  film_id     int NOT NULL REFERENCES film(id),
  starts_at   timestamptz NOT NULL,
  hall        text,
  lang        text NOT NULL CHECK (lang IN ('OV','DUB','SUB-EN','HU')),
  formats     text[] NOT NULL DEFAULT '{2D}',
  sold_out    boolean NOT NULL DEFAULT false,
  booking_url text,                          -- deep link to the exact screening
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cinema_id, starts_at, hall, film_id)
);
CREATE INDEX showtime_film_start ON showtime (film_id, starts_at);
CREATE INDEX showtime_cinema_start ON showtime (cinema_id, starts_at);

-- Time series: every scrape that sees a different price inserts a row.
CREATE TABLE ticket_price (
  id          bigserial PRIMARY KEY,
  cinema_id   int NOT NULL REFERENCES cinema(id),
  showtime_id bigint REFERENCES showtime(id),   -- NULL = cinema-level price list
  ticket_type text NOT NULL,                    -- full|student|senior|child|vip|glasses
  amount_huf  int NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_price_series ON ticket_price (cinema_id, ticket_type, observed_at DESC);

CREATE TABLE app_user (
  id          uuid PRIMARY KEY,
  auth_provider text NOT NULL,                  -- apple|google|email
  email       text,
  locale      text NOT NULL DEFAULT 'hu',
  tier        text NOT NULL DEFAULT 'free' CHECK (tier IN ('free','pro')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE device_token (
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  platform    text NOT NULL CHECK (platform IN ('ios','android')),
  token       text NOT NULL,
  PRIMARY KEY (user_id, token)
);

CREATE TABLE watchlist_item (
  user_id     uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  film_id     int NOT NULL REFERENCES film(id),
  rules       jsonb NOT NULL DEFAULT '{"presale":true,"rerun":true,"last":true}',
  favourite_cinemas int[] NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, film_id)
);
-- Free tier limit (5 active items) is enforced in the API layer, not here,
-- so it can change without a migration.

CREATE TABLE outbound_click (                   -- B2B click measurement
  id          bigserial PRIMARY KEY,
  showtime_id bigint REFERENCES showtime(id),
  cinema_id   int NOT NULL REFERENCES cinema(id),
  user_id     uuid,
  utm         jsonb NOT NULL,
  clicked_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE scrape_run (                       -- monitoring / alerting
  id          bigserial PRIMARY KEY,
  cinema_id   int NOT NULL REFERENCES cinema(id),
  started_at  timestamptz NOT NULL DEFAULT now(),
  status      text NOT NULL CHECK (status IN ('ok','structure_changed','error')),
  shows_found int,
  detail      text
);

CREATE TABLE featured_slot (                    -- sponsored premiere slots (phase 2)
  id          serial PRIMARY KEY,
  film_id     int NOT NULL REFERENCES film(id),
  city_id     int NOT NULL REFERENCES city(id),
  starts_on   date NOT NULL,
  ends_on     date NOT NULL,
  sponsor     text
);
