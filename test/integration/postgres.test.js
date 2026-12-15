// Integration tests: the real repository against a migrated PostgreSQL.
//
// They need DATABASE_URL pointing at a database where Flyway has already
// run every migration. Without it they are skipped, so `npm run
// test:integration` on a laptop with no database still passes.
const crypto = require('crypto');
const chai = require('chai');
const chaiHttp = require('chai-http');
const { createApp } = require('../../src/app');
const { PostgresRepository } = require('../../src/repository');
const { OutOfStockError } = require('../../src/errors');

chai.use(chaiHttp);
const { expect } = chai;

describe('Inventory API (integration, PostgreSQL)', function () {
  let repo;

  before(function () {
    if (!process.env.DATABASE_URL) this.skip();
    repo = new PostgresRepository(process.env.DATABASE_URL);
  });

  after(async () => { if (repo) await repo.close(); });

  async function newProduct() {
    const sku = `T-${crypto.randomBytes(4).toString('hex')}`;
    await repo.createProduct(sku, 'Integration test item', 10);
    return sku;
  }

  it('the schema is fully migrated', async () => {
    expect(await repo.schemaVersion()).to.equal('3');
  });

  it('the seed data is present', async () => {
    const skus = (await repo.listProducts()).map((p) => p.sku);
    expect(skus).to.include.members(['KB-101', 'MS-201', 'MN-301']);
  });

  it('records stock movements', async () => {
    const sku = await newProduct();
    expect((await repo.adjustStock(sku, 7, 'goods received')).stock_on_hand).to.equal(7);
    expect((await repo.adjustStock(sku, -2, 'sale')).stock_on_hand).to.equal(5);
  });

  it('rolls back a movement that would make stock negative', async () => {
    const sku = await newProduct();
    await repo.adjustStock(sku, 1, 'goods received');
    let error;
    try { await repo.adjustStock(sku, -5, 'sale'); } catch (err) { error = err; }
    expect(error).to.be.instanceOf(OutOfStockError);
    expect((await repo.getProduct(sku)).stock_on_hand).to.equal(1);
  });

  it('a duplicate SKU is rejected by the database', async () => {
    const res = await chai.request(createApp(repo)).post('/api/products')
      .send({ sku: 'KB-101', name: 'Dup', unit_price: 1 });
    expect(res).to.have.status(409);
  });

  it('the API is ready end to end', async () => {
    const res = await chai.request(createApp(repo)).get('/ready');
    expect(res.body.schema_version).to.equal('3');
  });
});
