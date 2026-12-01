import { Purchase, ProductVariant, Supplier, Warehouse } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, dateRange } from '../utils/helpers.js';
import { calculatePurchaseTotals, receivePurchaseItems } from '../services/purchaseService.js';
import { getNextSequence } from '../services/sequenceService.js';
import { logAudit } from '../services/notificationService.js';

async function hydratePurchaseItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw ApiError.badRequest('At least one line item is required');
  }

  const seenVariants = new Set();
  const hydratedItems = [];

  for (const it of items) {
    const variantId = String(it.variantId || it.variant || '').trim();
    if (!variantId) {
      throw ApiError.badRequest('Every line item must select a fragrance variant');
    }
    if (seenVariants.has(variantId)) {
      throw ApiError.badRequest('Duplicate fragrance variant in line items. Combine quantities into one row.');
    }
    seenVariants.add(variantId);

    const variant = await ProductVariant.findById(variantId).populate('product');
    if (!variant) throw ApiError.badRequest(`Variant not found: ${variantId}`);

    const qty = Math.floor(Number(it.quantity));
    const cost = Number(it.unitCost != null ? it.unitCost : variant.purchaseCost);
    const discount = Number(it.discount) || 0;
    const taxRate = Number(it.taxRate != null ? it.taxRate : variant.taxRate);

    if (!Number.isFinite(qty) || qty <= 0) throw ApiError.badRequest('Item quantity must be at least 1');
    if (!Number.isFinite(cost) || cost < 0) throw ApiError.badRequest('Item unit cost must be non-negative');
    if (!Number.isFinite(discount) || discount < 0) throw ApiError.badRequest('Item discount must be non-negative');
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      throw ApiError.badRequest('Item tax rate must be between 0 and 100');
    }

    hydratedItems.push({
      variant: variant._id,
      product: variant.product._id,
      name: `${variant.product.name} - ${variant.name || variant.sizeMl + 'ml ' + variant.concentration}`,
      sku: variant.sku,
      quantity: qty,
      receivedQty: 0,
      returnedQty: 0,
      unitCost: cost,
      discount,
      taxRate,
      batchNo: (it.batchNo || '').trim(),
      expiryDate: it.expiryDate ? new Date(it.expiryDate) : undefined,
    });
  }

  return hydratedItems;
}

export const getPurchases = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...dateRange(req.query, 'orderDate') };

  if (req.query.supplier) filter.supplier = req.query.supplier;
  if (req.query.warehouse) filter.warehouse = req.query.warehouse;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
  if (req.query.search && String(req.query.search).trim()) {
    const q = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(q, 'i');
    filter.$or = [{ number: regex }, { supplierInvoiceNo: regex }, { notes: regex }];
  }

  const [purchases, total] = await Promise.all([
    Purchase.find(filter)
      .sort({ orderDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('supplier warehouse createdBy'),
    Purchase.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(purchases, total, { page, limit }) });
});

export const getPurchaseById = asyncHandler(async (req, res) => {
  const purchase = await Purchase.findById(req.params.id)
    .populate('supplier warehouse branch createdBy approvedBy')
    .populate('items.product items.variant');

  if (!purchase) throw ApiError.notFound('Purchase order not found');
  res.json({ success: true, data: { purchase } });
});

export const createPurchase = asyncHandler(async (req, res) => {
  const {
    supplierId,
    warehouseId,
    branchId,
    orderDate,
    expectedDate,
    items,
    additionalCosts = 0,
    supplierInvoiceNo,
    supplierInvoiceDate,
    notes,
  } = req.body;

  if (!supplierId || !warehouseId || !items || !items.length) {
    throw ApiError.badRequest('Supplier, warehouse, and at least one item are required');
  }

  const extraCosts = Number(additionalCosts) || 0;
  if (!Number.isFinite(extraCosts) || extraCosts < 0) {
    throw ApiError.badRequest('Additional freight/customs cost must be non-negative');
  }

  const [supplier, warehouse] = await Promise.all([
    Supplier.findById(supplierId),
    Warehouse.findById(warehouseId),
  ]);
  if (!supplier) throw ApiError.badRequest('Selected supplier not found');
  if (!warehouse) throw ApiError.badRequest('Selected warehouse not found');

  const hydratedItems = await hydratePurchaseItems(items);
  const totals = await calculatePurchaseTotals(hydratedItems, extraCosts);
  const number = await getNextSequence('purchasePrefix', 'PO-');

  const purchase = new Purchase({
    number,
    supplier: supplier._id,
    warehouse: warehouse._id,
    branch: branchId || warehouse.branch || req.user?.branch || undefined,
    status: 'ordered',
    orderDate: orderDate ? new Date(orderDate) : new Date(),
    expectedDate: expectedDate ? new Date(expectedDate) : undefined,
    items: totals.items,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxTotal: totals.taxTotal,
    additionalCosts: totals.additionalCosts,
    grandTotal: totals.grandTotal,
    receivedValue: 0,
    paidAmount: 0,
    balanceDue: 0,
    supplierInvoiceNo: supplierInvoiceNo ? String(supplierInvoiceNo).trim() : '',
    supplierInvoiceDate: supplierInvoiceDate ? new Date(supplierInvoiceDate) : undefined,
    notes: notes ? String(notes).trim() : '',
    createdBy: req.user?._id,
  });

  await purchase.save();
  await purchase.populate('supplier warehouse createdBy');

  await logAudit({
    user: req.user,
    action: 'create_purchase',
    module: 'purchases',
    entityId: purchase._id,
    entityRef: purchase.number,
    description: `Created PO ${purchase.number} for ₹${purchase.grandTotal}`,
    req,
  });

  res.status(201).json({ success: true, message: 'Purchase order created successfully', data: { purchase } });
});

export const updatePurchase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const purchase = await Purchase.findById(id);
  if (!purchase) throw ApiError.notFound('Purchase order not found');

  const {
    supplierId,
    warehouseId,
    branchId,
    orderDate,
    expectedDate,
    items,
    additionalCosts,
    supplierInvoiceNo,
    supplierInvoiceDate,
    notes,
  } = req.body;

  const hasReceipts =
    purchase.status === 'received' ||
    purchase.status === 'partially_received' ||
    (purchase.receivedValue || 0) > 0 ||
    (purchase.receipts || []).length > 0;

  const isLocked = hasReceipts || purchase.status === 'cancelled' || purchase.status === 'returned';

  if (isLocked) {
    const attemptingStructuralEdit =
      items !== undefined ||
      (supplierId !== undefined && String(supplierId) !== String(purchase.supplier)) ||
      (warehouseId !== undefined && String(warehouseId) !== String(purchase.warehouse)) ||
      (additionalCosts !== undefined && Number(additionalCosts) !== Number(purchase.additionalCosts || 0));

    if (attemptingStructuralEdit) {
      throw ApiError.badRequest(
        'Line items, supplier, warehouse, and freight cannot be changed after stock is received or order is cancelled. You can still update invoice number, dates, and notes.'
      );
    }

    if (supplierInvoiceNo !== undefined) {
      purchase.supplierInvoiceNo = String(supplierInvoiceNo || '').trim();
    }
    if (supplierInvoiceDate !== undefined) {
      purchase.supplierInvoiceDate = supplierInvoiceDate ? new Date(supplierInvoiceDate) : undefined;
    }
    if (expectedDate !== undefined) {
      purchase.expectedDate = expectedDate ? new Date(expectedDate) : undefined;
    }
    if (notes !== undefined) {
      purchase.notes = String(notes || '').trim();
    }

    await purchase.save();
    await purchase.populate('supplier warehouse createdBy');

    await logAudit({
      user: req.user,
      action: 'update_purchase',
      module: 'purchases',
      entityId: purchase._id,
      entityRef: purchase.number,
      description: `Updated invoice details/notes for PO ${purchase.number}`,
      req,
    });

    return res.json({
      success: true,
      message: 'Purchase order details updated successfully',
      data: { purchase },
    });
  }

  // Full edit allowed for unreceived draft/ordered POs
  if (supplierId !== undefined) {
    const supplier = await Supplier.findById(supplierId);
    if (!supplier) throw ApiError.badRequest('Selected supplier not found');
    purchase.supplier = supplier._id;
  }

  if (warehouseId !== undefined) {
    const warehouse = await Warehouse.findById(warehouseId);
    if (!warehouse) throw ApiError.badRequest('Selected warehouse not found');
    purchase.warehouse = warehouse._id;
    purchase.branch = branchId || warehouse.branch || purchase.branch;
  } else if (branchId !== undefined) {
    purchase.branch = branchId || undefined;
  }

  if (orderDate !== undefined) {
    purchase.orderDate = orderDate ? new Date(orderDate) : purchase.orderDate;
  }
  if (expectedDate !== undefined) {
    purchase.expectedDate = expectedDate ? new Date(expectedDate) : undefined;
  }
  if (supplierInvoiceNo !== undefined) {
    purchase.supplierInvoiceNo = String(supplierInvoiceNo || '').trim();
  }
  if (supplierInvoiceDate !== undefined) {
    purchase.supplierInvoiceDate = supplierInvoiceDate ? new Date(supplierInvoiceDate) : undefined;
  }
  if (notes !== undefined) {
    purchase.notes = String(notes || '').trim();
  }

  const nextExtraCosts = additionalCosts !== undefined ? Number(additionalCosts) : Number(purchase.additionalCosts || 0);
  if (!Number.isFinite(nextExtraCosts) || nextExtraCosts < 0) {
    throw ApiError.badRequest('Additional freight/customs cost must be non-negative');
  }

  if (items !== undefined || additionalCosts !== undefined) {
    const itemsToCalc =
      items !== undefined
        ? await hydratePurchaseItems(items)
        : purchase.items.map((it) => ({
            variant: it.variant,
            product: it.product,
            name: it.name,
            sku: it.sku,
            quantity: it.quantity,
            receivedQty: it.receivedQty || 0,
            returnedQty: it.returnedQty || 0,
            unitCost: it.unitCost,
            discount: it.discount || 0,
            taxRate: it.taxRate || 0,
            batchNo: it.batchNo || '',
            expiryDate: it.expiryDate,
          }));

    const totals = await calculatePurchaseTotals(itemsToCalc, nextExtraCosts);
    purchase.items = totals.items;
    purchase.subtotal = totals.subtotal;
    purchase.discountTotal = totals.discountTotal;
    purchase.taxTotal = totals.taxTotal;
    purchase.additionalCosts = totals.additionalCosts;
    purchase.grandTotal = totals.grandTotal;
  }

  await purchase.save();
  await purchase.populate('supplier warehouse createdBy');

  await logAudit({
    user: req.user,
    action: 'update_purchase',
    module: 'purchases',
    entityId: purchase._id,
    entityRef: purchase.number,
    description: `Updated PO ${purchase.number} (total ₹${purchase.grandTotal})`,
    req,
  });

  res.json({ success: true, message: 'Purchase order updated successfully', data: { purchase } });
});

export const receiveItems = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { items, note } = req.body;

  if (!items || !items.length) {
    throw ApiError.badRequest('At least one item receipt must be specified');
  }

  const purchase = await receivePurchaseItems({
    purchaseId: id,
    itemsToReceive: items,
    user: req.user,
    note,
  });

  await logAudit({
    user: req.user,
    action: 'receive_purchase',
    module: 'purchases',
    entityId: purchase._id,
    entityRef: purchase.number,
    description: `Received goods for PO ${purchase.number}`,
    req,
  });

  res.json({ success: true, message: 'Goods received and inventory updated', data: { purchase } });
});

export const cancelPurchase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const purchase = await Purchase.findById(id);
  if (!purchase) throw ApiError.notFound('Purchase order not found');

  if (
    purchase.status === 'received' ||
    purchase.status === 'partially_received' ||
    (purchase.receivedValue || 0) > 0 ||
    (purchase.receipts || []).length > 0
  ) {
    throw ApiError.badRequest('Cannot cancel a purchase that has already received stock. Use purchase returns instead.');
  }

  purchase.status = 'cancelled';
  purchase.cancelledBy = req.user?._id;
  purchase.cancelledAt = new Date();
  await purchase.save();
  await purchase.populate('supplier warehouse createdBy');

  await logAudit({
    user: req.user,
    action: 'cancel_purchase',
    module: 'purchases',
    entityId: purchase._id,
    entityRef: purchase.number,
    description: `Cancelled PO ${purchase.number}`,
    req,
  });

  res.json({ success: true, message: 'Purchase order cancelled', data: { purchase } });
});

export const deletePurchase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const purchase = await Purchase.findById(id);
  if (!purchase) throw ApiError.notFound('Purchase order not found');

  if (
    purchase.status === 'received' ||
    purchase.status === 'partially_received' ||
    (purchase.receivedValue || 0) > 0 ||
    (purchase.receipts || []).length > 0
  ) {
    throw ApiError.badRequest('Cannot delete a purchase that has received inventory. Use returns instead.');
  }

  await Purchase.findByIdAndDelete(id);

  await logAudit({
    user: req.user,
    action: 'delete_purchase',
    module: 'purchases',
    entityId: purchase._id,
    entityRef: purchase.number,
    description: `Deleted PO ${purchase.number}`,
    req,
  });

  res.json({ success: true, message: 'Purchase order deleted successfully' });
});
