// Inventory API: a small Express service backed by PostgreSQL.
//
// createApp() takes an optional repository so unit tests can pass a fake
// one and never touch a real database.
const path = require('path');
const express = require('express');
const { ProductExistsError, OutOfStockError } = require('./errors');

function createApp(repo) {
  if (!repo) {
    const { PostgresRepository } = require('./repository');
    repo = new PostgresRepository(process.env.DATABASE_URL);
  }

  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Liveness: the process is up. No database call on purpose.
  app.get('/health', (req, res) => res.json({ status: 'up' }));

  // Readiness: can we reach the database, and which migration is it on?
  app.get('/ready', async (req, res) => {
    try {
      const schemaVersion = await repo.schemaVersion();
      res.json({ status: 'ready', schema_version: schemaVersion });
    } catch (err) {
      res.status(503).json({ status: 'not ready', error: err.message });
    }
  });

  // Jenkins bakes these into the image at build time (see Dockerfile).
  app.get('/version', (req, res) => {
    res.json({
      version: process.env.APP_VERSION || 'dev',
      git_commit: process.env.GIT_COMMIT || 'unknown',
      build_number: process.env.BUILD_NUMBER || 'local',
      environment: process.env.APP_ENV || 'local',
    });
  });

  app.get('/api/products', async (req, res, next) => {
    try {
      res.json(await repo.listProducts());
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/products/:sku', async (req, res, next) => {
    try {
      const product = await repo.getProduct(req.params.sku);
      if (!product) return res.status(404).json({ error: `product ${req.params.sku} not found` });
      res.json(product);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/products', async (req, res, next) => {
    const body = req.body || {};
    const missing = ['sku', 'name', 'unit_price'].filter((f) => !(f in body));
    if (missing.length) return res.status(400).json({ error: `missing fields: ${missing.join(', ')}` });

    const price = Number(body.unit_price);
    if (typeof body.unit_price === 'boolean' || Number.isNaN(price)) {
      return res.status(400).json({ error: 'unit_price must be a number' });
    }
    if (price < 0) return res.status(400).json({ error: 'unit_price must be zero or more' });

    try {
      const product = await repo.createProduct(body.sku, body.name, price);
      res.status(201).json(product);
    } catch (err) {
      if (err instanceof ProductExistsError) {
        return res.status(409).json({ error: `product ${body.sku} already exists` });
      }
      next(err);
    }
  });

  app.post('/api/products/:sku/stock', async (req, res, next) => {
    const body = req.body || {};
    const qty = body.qty_change;
    if (!Number.isInteger(qty) || qty === 0) {
      return res.status(400).json({ error: 'qty_change must be a non-zero integer' });
    }
    try {
      const product = await repo.adjustStock(req.params.sku, qty, body.reason || 'manual');
      if (!product) return res.status(404).json({ error: `product ${req.params.sku} not found` });
      res.json(product);
    } catch (err) {
      if (err instanceof OutOfStockError) return res.status(409).json({ error: err.message });
      next(err);
    }
  });

  // Anything unexpected: log it, hide the details from the caller.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

module.exports = { createApp };
