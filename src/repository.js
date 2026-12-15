// Data access for the Inventory API.
//
// All SQL lives here. The schema itself is owned by the Flyway migrations
// in db/migrations, never by the application.
const { Pool } = require('pg');
const { ProductExistsError, OutOfStockError } = require('./errors');

const COLUMNS = 'sku, name, unit_price, stock_on_hand';

function toProduct(row) {
  return {
    sku: row.sku,
    name: row.name,
    unit_price: Number(row.unit_price), // NUMERIC comes back as a string
    stock_on_hand: row.stock_on_hand,
  };
}

class PostgresRepository {
  constructor(connectionString) {
    this.pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, max: 5 });
  }

  // Latest successful migration, read from Flyway's own history table.
  async schemaVersion() {
    const { rows } = await this.pool.query(
      'SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1'
    );
    return rows.length ? rows[0].version : null;
  }

  async listProducts() {
    const { rows } = await this.pool.query(`SELECT ${COLUMNS} FROM products ORDER BY sku`);
    return rows.map(toProduct);
  }

  async getProduct(sku) {
    const { rows } = await this.pool.query(`SELECT ${COLUMNS} FROM products WHERE sku = $1`, [sku]);
    return rows.length ? toProduct(rows[0]) : null;
  }

  async createProduct(sku, name, unitPrice) {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO products (sku, name, unit_price) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
        [sku, name, unitPrice]
      );
      return toProduct(rows[0]);
    } catch (err) {
      if (err.code === '23505') throw new ProductExistsError(sku); // unique_violation
      throw err;
    }
  }

  // Record a stock movement and update the on-hand count in ONE transaction.
  async adjustStock(sku, qtyChange, reason) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        'SELECT id, stock_on_hand FROM products WHERE sku = $1 FOR UPDATE',
        [sku]
      );
      if (!rows.length) {
        await client.query('ROLLBACK');
        return null;
      }
      const newStock = rows[0].stock_on_hand + qtyChange;
      if (newStock < 0) {
        throw new OutOfStockError(`only ${rows[0].stock_on_hand} of ${sku} in stock`);
      }
      await client.query(
        'INSERT INTO stock_movements (product_id, qty_change, reason) VALUES ($1, $2, $3)',
        [rows[0].id, qtyChange, reason]
      );
      await client.query('UPDATE products SET stock_on_hand = $1 WHERE id = $2', [newStock, rows[0].id]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.getProduct(sku);
  }

  close() {
    return this.pool.end();
  }
}

module.exports = { PostgresRepository };
