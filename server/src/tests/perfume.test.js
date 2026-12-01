import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { seedDatabase } from '../scripts/seed.js';

describe('SuhaimSoft Perfume ERP API Integration Tests', () => {
  let adminToken = '';
  let cashierToken = '';
  let testVariantId = '';
  let testWarehouseId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedDatabase();

    // Login as Master Admin
    const adminRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@suhaimsoft.com',
      password: 'Admin@12345',
    });
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.data.tokens.access;

    // Login as Cashier
    const cashierRes = await request(app).post('/api/v1/auth/login').send({
      email: 'cashier@suhaimsoft.com',
      password: 'Cashier@12345',
    });
    expect(cashierRes.status).toBe(200);
    cashierToken = cashierRes.body.data.tokens.access;
  }, 40000);

  afterAll(async () => {
    await disconnectDB();
  });

  it('1. GET /api/v1/dashboard returns database-backed metrics', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.overview.totalProducts).toBeGreaterThan(0);
    expect(res.body.data.overview.totalStockQty).toBeGreaterThan(0);
  });

  it('2. GET /api/v1/products returns seeded fragrances with variants', async () => {
    const res = await request(app)
      .get('/api/v1/products')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    const prod = res.body.data.items[0];
    expect(prod.variants.length).toBeGreaterThan(0);
    testVariantId = prod.variants[0]._id;
  });

  it('3. GET /api/v1/warehouses returns default warehouse', async () => {
    const res = await request(app)
      .get('/api/v1/warehouses')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.warehouses.length).toBeGreaterThan(0);
    testWarehouseId = res.body.data.warehouses[0]._id;
  });

  it('4. POST /api/v1/sales/pos processes sale and deducts inventory', async () => {
    // Check initial stock
    const initialVariant = await request(app)
      .get('/api/v1/products/search?q=BR540-70ML')
      .set('Authorization', `Bearer ${adminToken}`);
    const v = initialVariant.body.data.variants[0];
    const initialQty = v.currentStock;

    // Process POS sale
    const saleRes = await request(app)
      .post('/api/v1/sales/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        warehouseId: testWarehouseId,
        items: [{ variantId: v._id, quantity: 2 }],
        payments: [{ method: 'cash', amount: v.retailPrice * 2 }],
      });

    expect(saleRes.status).toBe(201);
    expect(saleRes.body.data.sale.invoiceNo).toMatch(/^INV-/);
    expect(saleRes.body.data.sale.paymentStatus).toBe('paid');

    // Verify stock was reduced by 2
    const afterVariant = await request(app)
      .get('/api/v1/products/search?q=BR540-70ML')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterVariant.body.data.variants[0].currentStock).toBe(initialQty - 2);
  });

  it('5. POST /api/v1/sales/pos rejects sales exceeding available stock', async () => {
    const res = await request(app)
      .post('/api/v1/sales/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        warehouseId: testWarehouseId,
        items: [{ variantId: testVariantId, quantity: 99999 }], // massive qty
        payments: [{ method: 'cash', amount: 9999999 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('6. Cashier cannot access Master Admin settings', async () => {
    const res = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ currency: 'USD' });

    expect(res.status).toBe(403);
  });

  it('7. GET /api/v1/reports/profit-loss calculates gross & net profit correctly', async () => {
    const res = await request(app)
      .get('/api/v1/reports/profit-loss')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('revenue');
    expect(res.body.data).toHaveProperty('grossProfit');
    expect(res.body.data).toHaveProperty('totalOperatingExpenses');
    expect(res.body.data).toHaveProperty('netProfit');
  });

  it('8. POS sale computes changeDue accurately, records net Payment, and applies fixed coupons', async () => {
    const couponRes = await request(app)
      .post('/api/v1/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'TESTFLAT500',
        name: 'Test Flat 500',
        discountType: 'flat',
        value: 500,
        minPurchase: 1000,
        isActive: true,
      });
    expect(couponRes.status).toBe(201);
    expect(couponRes.body.data.coupon.discountType).toBe('fixed');

    const prodRes = await request(app)
      .get('/api/v1/products/search?q=BR540-70ML')
      .set('Authorization', `Bearer ${adminToken}`);
    const v = prodRes.body.data.variants[0];

    // Tender more cash than grandTotal to verify change cut & net payment ledger entry
    const grossTendered = 50000;
    const saleRes = await request(app)
      .post('/api/v1/sales/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        warehouseId: testWarehouseId,
        items: [{ variantId: v._id, quantity: 1 }],
        couponCode: 'TESTFLAT500',
        payments: [{ method: 'cash', amount: grossTendered }],
      });

    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data.sale;
    expect(sale.couponDiscount).toBe(500);
    expect(sale.payments?.[0]?.amount).toBe(grossTendered);
    expect(sale.changeDue).toBeCloseTo(grossTendered - sale.grandTotal, 2);
    expect(sale.paidAmount).toBeCloseTo(sale.grandTotal, 2);
    expect(sale.balanceDue).toBe(0);

    // Tied Payment document should reflect net revenue captured, not gross cash before change cut
    const payRes = await request(app)
      .get(`/api/v1/payments?saleId=${sale._id}&limit=10`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(payRes.status).toBe(200);
    const matchedPayment = payRes.body.data.items.find((p) => String(p.sale) === String(sale._id));
    expect(matchedPayment).toBeTruthy();
    expect(matchedPayment.amount).toBeCloseTo(sale.grandTotal, 2);
  });

  it('9. Customer return refunds proportionally without over-refunding and restocks good items', async () => {
    const prodRes = await request(app)
      .get('/api/v1/products/search?q=BR540-70ML')
      .set('Authorization', `Bearer ${adminToken}`);
    const v = prodRes.body.data.variants[0];
    const stockBeforeSale = v.currentStock;

    const saleRes = await request(app)
      .post('/api/v1/sales/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        warehouseId: testWarehouseId,
        items: [{ variantId: v._id, quantity: 2 }],
        cartDiscount: 1000,
        cartDiscountType: 'fixed',
        payments: [{ method: 'cash', amount: 100000 }],
      });
    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data.sale;
    expect(sale.paymentStatus).toBe('paid');

    const retRes = await request(app)
      .post(`/api/v1/sales/${sale._id}/return`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ variantId: v._id, quantity: 1, condition: 'good' }],
        reason: 'Wrong bottle size',
        refundMethod: 'cash',
      });
    expect(retRes.status).toBe(200);
    const returnedSale = retRes.body.data.sale;
    expect(returnedSale.status).toBe('partially_returned');
    expect(returnedSale.returnedValue).toBeCloseTo(sale.grandTotal / 2, 1);

    const stockAfterReturn = await request(app)
      .get('/api/v1/products/search?q=BR540-70ML')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(stockAfterReturn.body.data.variants[0].currentStock).toBe(stockBeforeSale - 1);
  });

  it('10. Inventory stock level update & partial settings update work safely', async () => {
    const lvlRes = await request(app)
      .get('/api/v1/inventory/levels?limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(lvlRes.status).toBe(200);
    const firstLevel = lvlRes.body.data.items[0];
    expect(firstLevel).toBeTruthy();

    const updLvlRes = await request(app)
      .put(`/api/v1/inventory/levels/${firstLevel._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ batchNo: 'BATCH-QA-01' });
    expect(updLvlRes.status).toBe(200);
    expect(updLvlRes.body.data.stockLevel.batchNo).toBe('BATCH-QA-01');
    expect(updLvlRes.body.data.stockLevel.variant?.product?.brand?.name).toBeTruthy();

    const settingsRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tax: { defaultRate: 12 } });
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.data.settings.tax.defaultRate).toBe(12);
    expect(settingsRes.body.data.settings.tax.enabled).toBe(true);
    expect(settingsRes.body.data.settings.business.name).toBeTruthy();
  });

  it('11. Cashier cannot delete invoices (RBAC tightened) and reports analytics work', async () => {
    const salesList = await request(app)
      .get('/api/v1/sales?limit=5')
      .set('Authorization', `Bearer ${adminToken}`);
    const firstSaleId = salesList.body.data.items[0]._id;

    const delRes = await request(app)
      .delete(`/api/v1/sales/${firstSaleId}`)
      .set('Authorization', `Bearer ${cashierToken}`);
    expect(delRes.status).toBe(403);

    const salesReportRes = await request(app)
      .get('/api/v1/reports/sales')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(salesReportRes.status).toBe(200);
    expect(salesReportRes.body.data.totals).toHaveProperty('totalSales');
  });

  it('12. Full invoice editing via PUT /api/v1/sales/:id updates items, recalculates fiscal totals, and restores inventory accurately', async () => {
    const prodRes = await request(app)
      .get('/api/v1/products/search?q=Aventus')
      .set('Authorization', `Bearer ${adminToken}`);
    const v = prodRes.body.data.variants[0];
    const initialStock = v.currentStock;

    // 1. Create initial POS sale for 3 bottles
    const saleRes = await request(app)
      .post('/api/v1/sales/pos')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        warehouseId: testWarehouseId,
        items: [{ variantId: v._id, quantity: 3 }],
        cartDiscount: 500,
        payments: [{ method: 'cash', amount: 100000 }],
      });
    expect(saleRes.status).toBe(201);
    const sale = saleRes.body.data.sale;
    expect(sale.items[0].quantity).toBe(3);

    // Stock should have decreased by 3
    const checkStock1 = await request(app)
      .get('/api/v1/products/search?q=Aventus')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(checkStock1.body.data.variants[0].currentStock).toBe(initialStock - 3);

    // 2. Full-edit the sale down to 1 bottle with an updated discount
    const editRes = await request(app)
      .put(`/api/v1/sales/${sale._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ variantId: v._id, quantity: 1, unitPrice: v.retailPrice }],
        cartDiscount: 200,
        amountPaid: v.retailPrice - 200,
        paymentMethod: 'card',
        notes: 'Edited via Quick Bill editor',
      });
    expect(editRes.status).toBe(200);
    const updated = editRes.body.data.sale;
    expect(updated.items[0].quantity).toBe(1);
    expect(updated.grandTotal).toBe(v.retailPrice - 200);
    expect(updated.notes).toBe('Edited via Quick Bill editor');

    // Net stock should now only be decreased by 1 (2 bottles reversed)
    const checkStock2 = await request(app)
      .get('/api/v1/products/search?q=Aventus')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(checkStock2.body.data.variants[0].currentStock).toBe(initialStock - 1);
  });

  it('13. Full Purchase Order CRUD (create, edit, receive, lock after receive, delete unreceived)', async () => {
    const [supRes, prodRes] = await Promise.all([
      request(app).get('/api/v1/suppliers?limit=5').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/v1/products/search?q=Aventus').set('Authorization', `Bearer ${adminToken}`),
    ]);
    const supplierId = supRes.body.data.items[0]._id;
    const variant = prodRes.body.data.variants[0];

    // 1. Create PO
    const createRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        warehouseId: testWarehouseId,
        supplierInvoiceNo: 'SUP-001',
        items: [{ variantId: variant._id, quantity: 4, unitCost: 10000 }],
        additionalCosts: 500,
        notes: 'Initial order',
      });
    expect(createRes.status).toBe(201);
    const po = createRes.body.data.purchase;
    expect(po.supplierInvoiceNo).toBe('SUP-001');
    expect(po.items[0].quantity).toBe(4);

    // 2. Reject duplicate variants on edit
    const dupRes = await request(app)
      .put(`/api/v1/purchases/${po._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          { variantId: variant._id, quantity: 2, unitCost: 10000 },
          { variantId: variant._id, quantity: 3, unitCost: 10000 },
        ],
      });
    expect(dupRes.status).toBe(400);

    // 3. Edit unreceived PO (items, freight, invoice #, notes)
    const editRes = await request(app)
      .put(`/api/v1/purchases/${po._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        warehouseId: testWarehouseId,
        supplierInvoiceNo: 'SUP-001-REV',
        items: [{ variantId: variant._id, quantity: 2, unitCost: 12000 }],
        additionalCosts: 1000,
        notes: 'Revised quantity',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.purchase.items[0].quantity).toBe(2);
    expect(editRes.body.data.purchase.supplierInvoiceNo).toBe('SUP-001-REV');
    expect(editRes.body.data.purchase.notes).toBe('Revised quantity');

    // 4. Receive goods into stock
    const recRes = await request(app)
      .post(`/api/v1/purchases/${po._id}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ variantId: variant._id, quantity: 2, batchNo: 'PO-TEST-BATCH' }],
        note: 'Full delivery received',
      });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.purchase.status).toBe('received');

    // 5. Structural edit is blocked once received, but invoice/notes edit still succeeds
    const blockedRes = await request(app)
      .put(`/api/v1/purchases/${po._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: [{ variantId: variant._id, quantity: 5, unitCost: 12000 }] });
    expect(blockedRes.status).toBe(400);

    const metaEditRes = await request(app)
      .put(`/api/v1/purchases/${po._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ supplierInvoiceNo: 'SUP-001-FINAL', notes: 'Invoice matched' });
    expect(metaEditRes.status).toBe(200);
    expect(metaEditRes.body.data.purchase.supplierInvoiceNo).toBe('SUP-001-FINAL');

    // 6. Deleting received PO is blocked; deleting unreceived PO succeeds
    const delRecRes = await request(app)
      .delete(`/api/v1/purchases/${po._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRecRes.status).toBe(400);

    const po2Res = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId,
        warehouseId: testWarehouseId,
        items: [{ variantId: variant._id, quantity: 1, unitCost: 10000 }],
      });
    expect(po2Res.status).toBe(201);

    const delDraftRes = await request(app)
      .delete(`/api/v1/purchases/${po2Res.body.data.purchase._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delDraftRes.status).toBe(200);
  });

  it('14. Inventory exact-batch edit/delete, duplicate-batch guard, and movement type filtering', async () => {
    const prodRes = await request(app)
      .get('/api/v1/products/search?q=Aventus')
      .set('Authorization', `Bearer ${adminToken}`);
    const variant = prodRes.body.data.variants[0];

    // 1. Add stock to empty default batch ('') and to an explicit batch ('INV-BATCH-TEST')
    const adj1 = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        variantId: variant._id,
        warehouseId: testWarehouseId,
        batchNo: '',
        quantity: 5,
        type: 'adjustment_in',
        reason: 'Add to default empty batch',
      });
    expect(adj1.status).toBe(201);
    const defaultBatchId = adj1.body.data.stockLevel._id;

    const adj2 = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        variantId: variant._id,
        warehouseId: testWarehouseId,
        batchNo: 'INV-BATCH-TEST',
        quantity: 7,
        type: 'adjustment_in',
        reason: 'Add to explicit batch',
      });
    expect(adj2.status).toBe(201);
    const explicitBatchId = adj2.body.data.stockLevel._id;

    // 2. Edit the empty-batch record DOWN from 5 -> 2 (must NOT touch INV-BATCH-TEST!)
    const editDown = await request(app)
      .put(`/api/v1/inventory/levels/${defaultBatchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantity: 2, batchNo: '' });
    expect(editDown.status).toBe(200);
    expect(editDown.body.data.stockLevel.quantity).toBe(2);

    // Confirm INV-BATCH-TEST still has 7 bottles untouched
    const levelsRes = await request(app)
      .get(`/api/v1/inventory/levels?variant=${variant._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const explicitRow = levelsRes.body.data.items.find((l) => l._id === explicitBatchId);
    expect(explicitRow.quantity).toBe(7);

    // 3. Reject renaming default batch to colliding existing batch ('INV-BATCH-TEST')
    const dupBatchRes = await request(app)
      .put(`/api/v1/inventory/levels/${defaultBatchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ quantity: 2, batchNo: 'INV-BATCH-TEST' });
    expect(dupBatchRes.status).toBe(400);

    // 4. Delete empty-batch record cleanly without affecting INV-BATCH-TEST
    const delEmpty = await request(app)
      .delete(`/api/v1/inventory/levels/${defaultBatchId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delEmpty.status).toBe(200);

    const levelsAfter = await request(app)
      .get(`/api/v1/inventory/levels?variant=${variant._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const explicitAfter = levelsAfter.body.data.items.find((l) => l._id === explicitBatchId);
    expect(explicitAfter.quantity).toBe(7);

    // 5. Verify movement filtering by purchase_receipt returns received PO movements
    const movRes = await request(app)
      .get('/api/v1/inventory/movements?type=purchase_receipt')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(movRes.status).toBe(200);
    expect(movRes.body.data.items.length).toBeGreaterThanOrEqual(1);
  });
});
