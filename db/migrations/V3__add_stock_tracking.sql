-- V3: stock on hand plus an audit trail of every movement.
-- The application updates both in one transaction (see app/repository.py).
ALTER TABLE products
    ADD COLUMN stock_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0);

CREATE TABLE stock_movements (
    id          BIGSERIAL    PRIMARY KEY,
    product_id  INTEGER      NOT NULL REFERENCES products(id),
    qty_change  INTEGER      NOT NULL CHECK (qty_change <> 0),
    reason      VARCHAR(64)  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_stock_movements_product ON stock_movements(product_id);
