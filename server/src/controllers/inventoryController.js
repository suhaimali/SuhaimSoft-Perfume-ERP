import mongoose from 'mongoose';
import { StockLevel, InventoryTransaction, StockTransfer, ProductVariant } from '../models/index.js';
import { MOVEMENT_TYPES } from '../models/Inventory.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, dateRange } from '../utils/helpers.js';
import { adjustStock } from '../services/inventoryService.js';
import { getNextSequence } from '../services/sequenceService.js';
import { logAudit } from '../services/notificationService.js';

export const getStockLevels = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });
  const filter = {};

  if (req.query.warehouse) filter.warehouse = req.query.warehouse;
  if (req.query.variant) filter.variant = req.query.variant;

  const [levels, total] = await Promise.all([
    StockLevel.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('warehouse')
      .populate({ path: 'variant', populate: { path: 'product', populate: { path: 'brand' } } }),
    StockLevel.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(levels, total, { page, limit }) });
});

export const getMovements = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });
  const filter = { ...dateRange(req.query, 'createdAt') };

  if (req.query.warehouse) filter.warehouse = req.query.warehouse;
  if (req.query.variant) filter.variant = req.query.variant;
  if (req.query.type) filter.type = req.query.type;

  const [movements, total] = await Promise.all([
    InventoryTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('warehouse product variant user'),
    InventoryTransaction.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(movements, total, { page, limit }) });
});

export const createAdjustment = asyncHandler(async (req, res) => {
  const { variantId, warehouseId, quantity, type, reason, batchNo, expiryDate } = req.body;
  if (!variantId || !warehouseId || quantity == null || !type) {
    throw ApiError.badRequest('Variant, warehouse, quantity, and adjustment type are required');
  }

  const validTypes = ['adjustment_in', 'adjustment_out', 'damaged', 'leaked', 'lost', 'expired'];
  if (!validTypes.includes(type)) {
    throw ApiError.badRequest(`Invalid adjustment type. Must be one of: ${validTypes.join(', ')}`);
  }

  // Adjustments out must be negative quantity, in positive
  let adjQty = Number(quantity);
  if (!Number.isFinite(adjQty) || adjQty === 0) {
    throw ApiError.badRequest('Quantity must be a non-zero number');
  }
  if (type === 'adjustment_in') {
    adjQty = Math.abs(adjQty);
  } else {
    adjQty = -Math.abs(adjQty);
  }

  const result = await adjustStock({
    variantId,
    warehouseId,
    quantity: adjQty,
    type,
    reason: reason || `Manual stock adjustment: ${type}`,
    batchNo: batchNo || '',
    expiryDate: expiryDate ? new Date(expiryDate) : undefined,
    user: req.user,
  });

  await logAudit({
    user: req.user,
    action: 'stock_adjustment',
    module: 'inventory',
    entityId: result.tx._id,
    description: `Adjusted ${adjQty} units of ${result.variant.sku} (${type}) in warehouse`,
    req,
  });

  res.status(201).json({ success: true, message: 'Stock adjustment recorded', data: result });
});

export const createTransfer = asyncHandler(async (req, res) => {
  const { fromWarehouseId, toWarehouseId, items, notes } = req.body;
  if (!fromWarehouseId || !toWarehouseId || !items || !items.length) {
    throw ApiError.badRequest('Source warehouse, destination warehouse, and at least one item are required');
  }
  if (fromWarehouseId === toWarehouseId) {
    throw ApiError.badRequest('Source and destination warehouses cannot be the same');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const number = await getNextSequence('transferPrefix', 'TRF-');
    const transferItems = [];

    for (const item of items) {
      const variant = await ProductVariant.findById(item.variantId).session(session);
      if (!variant) throw ApiError.badRequest(`Variant not found: ${item.variantId}`);

      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw ApiError.badRequest('Quantity must be greater than 0');

      // Deduct from source warehouse
      await adjustStock({
        variantId: variant._id,
        warehouseId: fromWarehouseId,
        quantity: -qty,
        type: 'transfer_out',
        reason: `Transfer ${number} to warehouse`,
        refModel: 'StockTransfer',
        refNumber: number,
        user: req.user,
        session,
      });

      // Add to destination warehouse
      await adjustStock({
        variantId: variant._id,
        warehouseId: toWarehouseId,
        quantity: qty,
        type: 'transfer_in',
        reason: `Transfer ${number} from warehouse`,
        refModel: 'StockTransfer',
        refNumber: number,
        user: req.user,
        session,
      });

      transferItems.push({
        variant: variant._id,
        product: variant.product,
        name: variant.name,
        sku: variant.sku,
        quantity: qty,
      });
    }

    const transfer = new StockTransfer({
      number,
      fromWarehouse: fromWarehouseId,
      toWarehouse: toWarehouseId,
      items: transferItems,
      status: 'completed',
      notes,
      createdBy: req.user?._id,
      receivedBy: req.user?._id,
      receivedAt: new Date(),
    });

    await transfer.save({ session });
    await session.commitTransaction();
    session.endSession();

    res.status(201).json({ success: true, message: 'Stock transfer completed successfully', data: { transfer } });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

export const getTransfers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const [transfers, total] = await Promise.all([
    StockTransfer.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('fromWarehouse toWarehouse createdBy'),
    StockTransfer.countDocuments(),
  ]);

  res.json({ success: true, data: paged(transfers, total, { page, limit }) });
});

export const updateStockLevel = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { quantity, batchNo, expiryDate, warehouseId } = req.body;

  const stockLevel = await StockLevel.findById(id).populate('variant');
  if (!stockLevel) {
    throw ApiError.notFound('Stock level record not found');
  }

  const targetBatch = batchNo !== undefined ? String(batchNo || '').trim() : stockLevel.batchNo || '';
  const targetWarehouse =
    warehouseId && String(warehouseId) !== String(stockLevel.warehouse)
      ? warehouseId
      : stockLevel.warehouse;

  // Prevent unique-index collision if batch or warehouse changed
  if (
    stockLevel.variant &&
    (targetBatch !== (stockLevel.batchNo || '') || String(targetWarehouse) !== String(stockLevel.warehouse))
  ) {
    const duplicate = await StockLevel.findOne({
      _id: { $ne: id },
      variant: stockLevel.variant._id,
      warehouse: targetWarehouse,
      batchNo: targetBatch,
    });
    if (duplicate) {
      throw ApiError.badRequest(
        'A stock record for this perfume variant, warehouse, and batch already exists.'
      );
    }
  }

  const oldQty = stockLevel.quantity;
  const newQty = quantity != null && quantity !== '' ? Math.floor(Number(quantity)) : oldQty;
  if (!Number.isFinite(newQty) || newQty < 0) {
    throw ApiError.badRequest('Quantity must be a non-negative number');
  }
  const diff = newQty - oldQty;

  if (diff !== 0) {
    if (!stockLevel.variant) {
      throw ApiError.badRequest('Cannot adjust quantity because the linked product variant no longer exists');
    }
    await adjustStock({
      variantId: stockLevel.variant._id,
      warehouseId: stockLevel.warehouse,
      stockLevelId: stockLevel._id,
      quantity: diff,
      type: diff > 0 ? 'adjustment_in' : 'adjustment_out',
      reason: `Direct stock level edit from ${oldQty} to ${newQty}`,
      batchNo: stockLevel.batchNo || '',
      user: req.user,
    });
  }

  // Apply metadata updates without overwriting the freshly adjusted quantity!
  const metaUpdate = {};
  if (batchNo !== undefined) metaUpdate.batchNo = targetBatch;
  if (expiryDate !== undefined) metaUpdate.expiryDate = expiryDate ? new Date(expiryDate) : null;
  if (warehouseId && String(warehouseId) !== String(stockLevel.warehouse)) {
    metaUpdate.warehouse = warehouseId;
  }

  if (Object.keys(metaUpdate).length > 0) {
    await StockLevel.findByIdAndUpdate(id, { $set: metaUpdate }, { runValidators: true });
  }

  await logAudit({
    user: req.user,
    action: 'stock_update',
    module: 'inventory',
    entityId: stockLevel._id,
    description: `Updated stock level ${stockLevel._id}: quantity ${oldQty} -> ${newQty}`,
    req,
  });

  const updated = await StockLevel.findById(id)
    .populate('warehouse')
    .populate({ path: 'variant', populate: { path: 'product', populate: { path: 'brand' } } });

  res.json({ success: true, message: 'Stock level updated successfully', data: { stockLevel: updated } });
});

export const deleteStockLevel = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const stockLevel = await StockLevel.findById(id).populate('variant');
  if (!stockLevel) {
    throw ApiError.notFound('Stock level record not found');
  }

  if (stockLevel.quantity !== 0 && stockLevel.variant) {
    await adjustStock({
      variantId: stockLevel.variant._id,
      warehouseId: stockLevel.warehouse,
      stockLevelId: stockLevel._id,
      quantity: -stockLevel.quantity,
      type: stockLevel.quantity > 0 ? 'adjustment_out' : 'adjustment_in',
      reason: `Stock level record deleted by user (${stockLevel.quantity} units cleared)`,
      batchNo: stockLevel.batchNo || '',
      user: req.user,
    });
  }

  await StockLevel.findByIdAndDelete(id);

  await logAudit({
    user: req.user,
    action: 'stock_delete',
    module: 'inventory',
    entityId: id,
    description: `Deleted stock level record ${id}`,
    req,
  });

  res.json({ success: true, message: 'Stock level record deleted successfully' });
});

export const updateMovement = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason, batchNo, expiryDate, type } = req.body;
  const tx = await InventoryTransaction.findById(id);
  if (!tx) throw ApiError.notFound('Movement record not found');

  if (type !== undefined && !MOVEMENT_TYPES.includes(type)) {
    throw ApiError.badRequest(`Invalid movement type: ${type}`);
  }
  if (reason !== undefined) tx.reason = String(reason).trim();
  if (batchNo !== undefined) tx.batchNo = String(batchNo).trim();
  if (expiryDate !== undefined) tx.expiryDate = expiryDate ? new Date(expiryDate) : null;
  if (type !== undefined) tx.type = type;

  await tx.save();

  await logAudit({
    user: req.user,
    action: 'movement_update',
    module: 'inventory',
    entityId: tx._id,
    description: `Updated inventory transaction ${tx._id}`,
    req,
  });

  const updated = await InventoryTransaction.findById(id).populate('warehouse product variant user');
  res.json({ success: true, message: 'Movement record updated successfully', data: { movement: updated } });
});

export const deleteMovement = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const tx = await InventoryTransaction.findById(id);
  if (!tx) throw ApiError.notFound('Movement record not found');

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // Reverse stock impact on both matching StockLevel and ProductVariant.currentStock
    if (tx.quantity && tx.variant && tx.warehouse) {
      let stockLevel = await StockLevel.findOne({
        variant: tx.variant,
        warehouse: tx.warehouse,
        batchNo: tx.batchNo || '',
      }).session(session);
      if (!stockLevel) {
        stockLevel = await StockLevel.findOne({ variant: tx.variant, warehouse: tx.warehouse }).session(session);
      }

      if (stockLevel) {
        const prevQty = stockLevel.quantity;
        stockLevel.quantity = Math.max(0, prevQty - tx.quantity);
        const actualDelta = stockLevel.quantity - prevQty;
        await stockLevel.save({ session });

        const variant = await ProductVariant.findById(tx.variant).session(session);
        if (variant) {
          variant.currentStock = Math.max(0, (variant.currentStock || 0) + actualDelta);
          await variant.save({ session });
        }
      }
    }

    await InventoryTransaction.findByIdAndDelete(id).session(session);
    await session.commitTransaction();
    session.endSession();
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }

  await logAudit({
    user: req.user,
    action: 'movement_delete',
    module: 'inventory',
    entityId: id,
    description: `Deleted inventory transaction ${id}`,
    req,
  });

  res.json({ success: true, message: 'Movement record deleted successfully' });
});
