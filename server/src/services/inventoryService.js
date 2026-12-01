import { ProductVariant, StockLevel, InventoryTransaction, BusinessSetting, Warehouse } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { createNotification } from './notificationService.js';

export async function adjustStock({
  variantId,
  warehouseId,
  stockLevelId = null,
  quantity, // positive for stock IN, negative for stock OUT
  type,
  reason,
  batchNo = '',
  expiryDate,
  unitCost = 0,
  refModel = null,
  refId = null,
  refNumber = '',
  user = null,
  session = null,
}) {
  const numericQty = Number(quantity);
  if (!Number.isFinite(numericQty) || numericQty === 0) {
    throw ApiError.badRequest('Stock adjustment quantity must be a non-zero number');
  }

  const settings = await BusinessSetting.findOne({ key: 'default' }).session(session);
  const allowNegative = settings?.stock?.allowNegativeStock ?? false;

  const variant = await ProductVariant.findById(variantId).session(session);
  if (!variant) throw ApiError.notFound('Product variant not found');

  const warehouse = await Warehouse.findById(warehouseId).session(session);
  if (!warehouse) throw ApiError.notFound('Warehouse not found');

  const newTotalStock = (variant.currentStock || 0) + numericQty;
  if (newTotalStock < 0 && !allowNegative) {
    throw ApiError.badRequest(
      `Total available stock for SKU ${variant.sku} is insufficient. Current: ${variant.currentStock || 0}, Requested deduction: ${Math.abs(numericQty)}`
    );
  }

  // Deductions across batches (FEFO/FIFO) when no explicit batchNo or stockLevelId is given
  const batchChanges = [];

  if (stockLevelId) {
    const exactLevel = await StockLevel.findById(stockLevelId).session(session);
    if (!exactLevel) {
      throw ApiError.notFound('Stock level record not found');
    }
    const newLocationQty = (exactLevel.quantity || 0) + numericQty;
    if (newLocationQty < 0 && !allowNegative) {
      throw ApiError.badRequest(
        `Insufficient stock in ${warehouse.name} for SKU ${variant.sku}. Available: ${exactLevel.quantity}, Requested: ${Math.abs(numericQty)}`
      );
    }
    exactLevel.quantity = newLocationQty;
    if (expiryDate && !exactLevel.expiryDate) {
      exactLevel.expiryDate = expiryDate;
    }
    await exactLevel.save({ session });
    batchChanges.push({ stockLevel: exactLevel, delta: numericQty });
  } else if (numericQty < 0 && !batchNo) {
    let remainingToDeduct = Math.abs(numericQty);
    const availableBatches = await StockLevel.find({
      variant: variantId,
      warehouse: warehouseId,
      quantity: { $gt: 0 },
    })
      .sort({ expiryDate: 1, createdAt: 1 })
      .session(session);

    const totalWarehouseAvailable = availableBatches.reduce((sum, b) => sum + (b.quantity || 0), 0);
    if (totalWarehouseAvailable < remainingToDeduct && !allowNegative) {
      throw ApiError.badRequest(
        `Insufficient stock in ${warehouse.name} for SKU ${variant.sku}. Available: ${totalWarehouseAvailable}, Requested: ${remainingToDeduct}`
      );
    }

    for (const sl of availableBatches) {
      if (remainingToDeduct <= 0) break;
      const take = Math.min(sl.quantity, remainingToDeduct);
      sl.quantity -= take;
      await sl.save({ session });
      batchChanges.push({ stockLevel: sl, delta: -take });
      remainingToDeduct -= take;
    }

    // Only reachable if allowNegative is true and stock fell below 0
    if (remainingToDeduct > 0) {
      let fallback = availableBatches[availableBatches.length - 1];
      if (!fallback) {
        fallback = await StockLevel.findOne({ variant: variantId, warehouse: warehouseId }).session(session);
      }
      if (!fallback) {
        fallback = new StockLevel({
          variant: variantId,
          product: variant.product,
          warehouse: warehouseId,
          batchNo: '',
          expiryDate,
          quantity: 0,
        });
      }
      fallback.quantity -= remainingToDeduct;
      await fallback.save({ session });
      batchChanges.push({ stockLevel: fallback, delta: -remainingToDeduct });
    }
  } else {
    let stockLevel = null;
    if (batchNo) {
      stockLevel = await StockLevel.findOne({
        variant: variantId,
        warehouse: warehouseId,
        batchNo,
      }).session(session);
    } else {
      stockLevel = await StockLevel.findOne({
        variant: variantId,
        warehouse: warehouseId,
        batchNo: '',
      }).session(session);
    }

    if (!stockLevel) {
      if (numericQty < 0 && !allowNegative) {
        throw ApiError.badRequest(
          `Insufficient stock in ${warehouse.name} for SKU ${variant.sku}. Available: 0, Requested: ${Math.abs(numericQty)}`
        );
      }
      stockLevel = new StockLevel({
        variant: variantId,
        product: variant.product,
        warehouse: warehouseId,
        batchNo: batchNo || '',
        expiryDate,
        quantity: 0,
      });
    }

    const newLocationQty = stockLevel.quantity + numericQty;
    if (newLocationQty < 0 && !allowNegative) {
      throw ApiError.badRequest(
        `Insufficient stock in ${warehouse.name} for SKU ${variant.sku}. Available: ${stockLevel.quantity}, Requested: ${Math.abs(numericQty)}`
      );
    }

    stockLevel.quantity = newLocationQty;
    if (expiryDate && !stockLevel.expiryDate) {
      stockLevel.expiryDate = expiryDate;
    }
    await stockLevel.save({ session });
    batchChanges.push({ stockLevel, delta: numericQty });
  }

  // Update variant total current stock and moving average cost
  const prevTotalStock = variant.currentStock || 0;
  variant.currentStock = newTotalStock;

  if (numericQty > 0 && unitCost > 0) {
    const prevStock = Math.max(0, prevTotalStock);
    const prevCost = variant.avgCost || variant.purchaseCost || 0;
    const totalCostValue = prevStock * prevCost + numericQty * unitCost;
    const totalUnits = prevStock + numericQty;
    if (totalUnits > 0) {
      variant.avgCost = Math.round((totalCostValue / totalUnits) * 100) / 100;
    }
  }
  await variant.save({ session });

  // Record immutable inventory transactions per batch touched
  let runningTotal = prevTotalStock;
  const transactions = [];
  for (const { stockLevel: sl, delta } of batchChanges) {
    runningTotal += delta;
    const tx = new InventoryTransaction({
      variant: variantId,
      product: variant.product,
      warehouse: warehouseId,
      branch: warehouse.branch,
      batchNo: sl.batchNo || batchNo || '',
      expiryDate: sl.expiryDate,
      type,
      quantity: delta,
      balanceAfter: runningTotal,
      locationBalanceAfter: sl.quantity,
      unitCost: unitCost || variant.purchaseCost || 0,
      reason: reason || `${type} transaction`,
      refModel,
      refId,
      refNumber,
      user: user?._id || user?.id,
    });
    await tx.save({ session });
    transactions.push(tx);
  }

  // Check alert thresholds asynchronously against committed DB state
  if (type !== 'transfer_out' && newTotalStock <= (variant.minStock ?? 5)) {
    const targetVariantId = variant._id;
    setTimeout(async () => {
      try {
        const latest = await ProductVariant.findById(targetVariantId).lean();
        if (!latest) return;
        const qtyNow = latest.currentStock || 0;
        const minThreshold = latest.minStock ?? 5;
        if (qtyNow <= 0) {
          await createNotification({
            type: 'out_of_stock',
            severity: 'danger',
            audience: 'inventory:view',
            title: `Out of Stock: ${latest.name || latest.sku}`,
            message: `Variant ${latest.sku} has reached 0 units in stock.`,
            link: `/inventory`,
            dedupeKey: `out_stock_${latest._id}`,
          });
        } else if (qtyNow <= minThreshold) {
          await createNotification({
            type: 'low_stock',
            severity: 'warning',
            audience: 'inventory:view',
            title: `Low Stock Alert: ${latest.name || latest.sku}`,
            message: `Variant ${latest.sku} current stock (${qtyNow}) is at or below reorder threshold (${minThreshold}).`,
            link: `/inventory`,
            dedupeKey: `low_stock_${latest._id}`,
          });
        }
      } catch {
        // quiet fallback
      }
    }, 150);
  }

  const lastChange = batchChanges[batchChanges.length - 1];
  return {
    stockLevel: lastChange.stockLevel,
    variant,
    tx: transactions[transactions.length - 1],
    transactions,
  };
}

export async function getWarehouseStockLevels(warehouseId, query = {}) {
  const filter = { warehouse: warehouseId };
  if (query.variant) filter.variant = query.variant;
  return StockLevel.find(filter).populate({
    path: 'variant',
    populate: { path: 'product', populate: { path: 'brand' } },
  });
}
