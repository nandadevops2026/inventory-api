// Unit tests: the Express app with an in-memory fake repository.
// No database and no network, so they run in seconds on any agent.
const chai = require('chai');
const chaiHttp = require('chai-http');
const { createApp } = require('../../src/app');
const { ProductExistsError, OutOfStockError } = require('../../src/errors');

chai.use(chaiHttp);
const { expect } = chai;

class FakeRepo {
  constructor({ healthy = true } = {}) {
    this.healthy = healthy;
    this.products = {
      'KB-101': { sku: 'KB-101', name: 'Mechanical keyboard', unit_price: 79, stock_on_hand: 5 },
    };
  }
  async schemaVersion() {
    if (!this.healthy) throw new Error('connection refused');
    return '3';
  }
  async listProducts() { return Object.values(this.products); }
  async getProduct(sku) { return this.products[sku] || null; }
  async createProduct(sku, name, unitPrice) {
    if (this.products[sku]) throw new ProductExistsError(sku);
    this.products[sku] = { sku, name, unit_price: unitPrice, stock_on_hand: 0 };
    return this.products[sku];
  }
  async adjustStock(sku, qty) {
    const p = this.products[sku];
    if (!p) return null;
    if (p.stock_on_hand + qty < 0) throw new OutOfStockError(`only ${p.stock_on_hand} of ${sku} in stock`);
    p.stock_on_hand += qty;
    return p;
  }
}

describe('Inventory API (unit)', () => {
  let app;
  beforeEach(() => { app = createApp(new FakeRepo()); });

  describe('health and readiness', () => {
    it('GET /health works even when the database is down', async () => {
      const res = await chai.request(createApp(new FakeRepo({ healthy: false }))).get('/health');
      expect(res).to.have.status(200);
    });

    it('GET /ready reports the schema version', async () => {
      const res = await chai.request(app).get('/ready');
      expect(res).to.have.status(200);
      expect(res.body.schema_version).to.equal('3');
    });

    it('GET /ready returns 503 when the database is down', async () => {
      const res = await chai.request(createApp(new FakeRepo({ healthy: false }))).get('/ready');
      expect(res).to.have.status(503);
      expect(res.body.error).to.include('connection refused');
    });

    it('GET /version shows the build that made the image', async () => {
      process.env.APP_VERSION = '1.4.0';
      process.env.BUILD_NUMBER = '42';
      const res = await chai.request(app).get('/version');
      delete process.env.APP_VERSION;
      delete process.env.BUILD_NUMBER;
      expect(res.body).to.include({ version: '1.4.0', build_number: '42' });
    });
  });

  describe('products', () => {
    it('lists products', async () => {
      const res = await chai.request(app).get('/api/products');
      expect(res).to.have.status(200);
      expect(res.body[0].sku).to.equal('KB-101');
    });

    it('gets one product, or 404', async () => {
      expect(await chai.request(app).get('/api/products/KB-101')).to.have.status(200);
      expect(await chai.request(app).get('/api/products/NOPE')).to.have.status(404);
    });

    it('creates a product with zero stock', async () => {
      const res = await chai.request(app).post('/api/products').send({ sku: 'PN-1', name: 'Pen', unit_price: 1.5 });
      expect(res).to.have.status(201);
      expect(res.body.stock_on_hand).to.equal(0);
    });

    [
      [{ sku: 'X' }, 'missing fields'],
      [{ sku: 'X', name: 'X', unit_price: 'abc' }, 'must be a number'],
      [{ sku: 'X', name: 'X', unit_price: -1 }, 'zero or more'],
    ].forEach(([body, message]) => {
      it(`rejects ${JSON.stringify(body)}`, async () => {
        const res = await chai.request(app).post('/api/products').send(body);
        expect(res).to.have.status(400);
        expect(res.body.error).to.include(message);
      });
    });

    it('returns 409 for a duplicate SKU', async () => {
      const res = await chai.request(app).post('/api/products').send({ sku: 'KB-101', name: 'Dup', unit_price: 1 });
      expect(res).to.have.status(409);
    });
  });

  describe('stock movements', () => {
    it('adds stock', async () => {
      const res = await chai.request(app).post('/api/products/KB-101/stock').send({ qty_change: 3 });
      expect(res).to.have.status(200);
      expect(res.body.stock_on_hand).to.equal(9);
    });

    it('refuses to go below zero', async () => {
      const res = await chai.request(app).post('/api/products/KB-101/stock').send({ qty_change: -10 });
      expect(res).to.have.status(409);
    });

    [0, '5', 1.5, true, null].forEach((qty) => {
      it(`rejects qty_change=${JSON.stringify(qty)}`, async () => {
        const res = await chai.request(app).post('/api/products/KB-101/stock').send({ qty_change: qty });
        expect(res).to.have.status(400);
      });
    });

    it('returns 404 for an unknown product', async () => {
      const res = await chai.request(app).post('/api/products/NOPE/stock').send({ qty_change: 1 });
      expect(res).to.have.status(404);
    });
  });
});
