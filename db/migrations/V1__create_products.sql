-- V1: the product catalogue.
-- Flyway runs each versioned file exactly once, in order, and records it in
-- flyway_schema_history. Never edit a file after it has run anywhere:
-- add a new V<n>__ file instead.
CREATE TABLE products (
    id          SERIAL        PRIMARY KEY,
    sku         VARCHAR(32)   NOT NULL UNIQUE,
    name        VARCHAR(200)  NOT NULL,
    unit_price  NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
