import mongoose from 'mongoose';
import { Sale, ProductVariant, Customer, BusinessSetting, Coupon, Payment, Warehouse } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { adjustStock } from './inventoryService.js';
import { getNextSequence } from './sequenceService.js';
import { round2 } from '../utils/helpers.js';

async function computeAndApplySale({
  sale,
  invoiceNo,
  branchId,
  warehouseId,
  customerId = null,
  customerName = 'Walk-in Customer',
  customerPhone = '',
  priceType = 'retail',
  items = [],
  cartDiscount = 0,
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  payments = [],
  notes = '',
  user,
  session,
}) {
  const settings = await BusinessSetting.findOne({ key: 'default' }).session(session);
  const loyaltySettings = settings?.loyalty || { enabled: true, pointsPer100: 1, pointValue: 1, minRedeemPoints: 50 };

  const warehouse = await Warehouse.findById(warehouseId).session(session);
  if (!warehouse) throw ApiError.badRequest('Selected warehouse not found');
  const resolvedBranchId = branchId || warehouse.branch || user?.branch;

  let customer = null;
  if (customerId) {
    customer = await Customer.findById(customerId).session(session);
    if (!customer) throw ApiError.badRequest('Selected customer not found');
    if (customer.type === 'wholesale') {
      priceType = 'wholesale';
    }
  }

  let subtotal = 0;
  let itemDiscountTotal = 0;
  let taxableTotal = 0;
  let taxTotal = 0;
  let cogsTotal = 0;
  const processedItems = [];

  for (const item of items) {
    const variant = await ProductVariant.findById(item.variantId)
      .populate({ path: 'product', populate: { path: 'brand' } })
      .session(session);

    if (!variant) throw ApiError.badRequest(`Variant not found: ${item.variantId}`);
    if (!variant.isActive) throw ApiError.badRequest(`Product variant ${variant.sku} is not active`);
    if (!variant.product) throw ApiError.badRequest(`Parent product missing for variant ${variant.sku}`);

    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw ApiError.badRequest(`Quantity must be greater than 0 for ${variant.sku}`);
    }

    let unitPrice = variant.retailPrice;
    if (item.unitPrice != null && item.unitPrice !== '' && Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) >= 0) {
      unitPrice = round2(Number(item.unitPrice));
    } else if (priceType === 'wholesale' && variant.wholesalePrice != null && variant.wholesalePrice > 0) {
      unitPrice = variant.wholesalePrice;
    } else if (variant.discountPrice != null && variant.discountPrice > 0) {
      unitPrice = variant.discountPrice;
    }

    let lineDiscount = Math.max(0, Number(item.discount) || 0);
    if (lineDiscount > unitPrice * qty) {
      lineDiscount = round2(unitPrice * qty);
    }

    const taxEnabled = settings?.tax?.enabled ?? true;
    const taxRate = taxEnabled ? (variant.taxRate || 0) : 0;
    const isInclusive = variant.taxInclusive ?? true;

    const grossLine = round2(unitPrice * qty - lineDiscount);
    let lineTaxable = grossLine;
    let lineTax = 0;

    if (isInclusive && taxRate > 0) {
      lineTaxable = round2(grossLine / (1 + taxRate / 100));
      lineTax = round2(grossLine - lineTaxable);
    } else if (!isInclusive && taxRate > 0) {
      lineTaxable = grossLine;
      lineTax = round2(grossLine * (taxRate / 100));
    }

    const lineTotal = round2(lineTaxable + lineTax);
    const lineCost = round2((variant.avgCost || variant.purchaseCost || 0) * qty);

    subtotal += unitPrice * qty;
    itemDiscountTotal += lineDiscount;
    taxableTotal += lineTaxable;
    taxTotal += lineTax;
    cogsTotal += lineCost;

    processedItems.push({
      variant: variant._id,
      product: variant.product._id,
      name: `${variant.product.name} - ${variant.name || variant.sizeMl + 'ml ' + variant.concentration}`,
      sku: variant.sku,
      brandName: variant.product.brand?.name || '',
      sizeMl: variant.sizeMl,
      concentration: variant.concentration,
      quantity: qty,
      unitPrice,
      discount: lineDiscount,
      taxRate,
      taxInclusive: isInclusive,
      taxableValue: lineTaxable,
      taxAmount: lineTax,
      lineTotal,
      unitCost: variant.avgCost || variant.purchaseCost || 0,
      batchNo: item.batchNo || '',
    });
  }

  let couponDiscount = 0;
  let appliedCouponCode = undefined;
  if (couponCode && String(couponCode).trim()) {
    const normalizedCode = String(couponCode).trim().toUpperCase();
    const coupon = await Coupon.findOne({
      code: normalizedCode,
      isActive: true,
    }).session(session);

    if (!coupon) {
      throw ApiError.badRequest(`Coupon code "${normalizedCode}" is invalid or inactive`);
    }

    const now = new Date();
    if (coupon.validFrom && coupon.validFrom > now) {
      throw ApiError.badRequest(`Coupon "${normalizedCode}" is not active yet`);
    }
    if (coupon.validTo && coupon.validTo < now) {
      throw ApiError.badRequest(`Coupon "${normalizedCode}" has expired`);
    }
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      throw ApiError.badRequest(`Coupon "${normalizedCode}" has reached its usage limit`);
    }
    if (coupon.customerType && coupon.customerType !== 'all') {
      const custType = customer?.type || 'retail';
      if (coupon.customerType !== custType) {
        throw ApiError.badRequest(`Coupon "${normalizedCode}" is valid only for ${coupon.customerType} customers`);
      }
    }
    if (coupon.minPurchase && subtotal < coupon.minPurchase) {
      throw ApiError.badRequest(`Coupon "${normalizedCode}" requires a minimum purchase of Rs. ${coupon.minPurchase}`);
    }

    if (coupon.discountType === 'percent') {
      couponDiscount = round2((subtotal * coupon.value) / 100);
      if (coupon.maxDiscount && couponDiscount > coupon.maxDiscount) {
        couponDiscount = coupon.maxDiscount;
      }
    } else {
      couponDiscount = Math.min(coupon.value, subtotal);
    }

    coupon.usedCount += 1;
    await coupon.save({ session });
    appliedCouponCode = coupon.code;
  }

  const safeCartDiscount = round2(Math.max(0, Number(cartDiscount) || 0));

  let taxExclusiveAddon = 0;
  for (const line of processedItems) {
    if (!line.taxInclusive && line.taxAmount > 0) {
      taxExclusiveAddon += line.taxAmount;
    }
  }

  const preLoyaltyTotal = Math.max(
    0,
    round2(subtotal - (itemDiscountTotal + safeCartDiscount + couponDiscount) + taxExclusiveAddon)
  );

  let loyaltyDiscount = 0;
  let pointsRedeemed = 0;
  const requestedPoints = Math.floor(Math.max(0, Number(loyaltyPointsToRedeem) || 0));
  if (customer && loyaltySettings.enabled && requestedPoints > 0 && preLoyaltyTotal > 0) {
    const pointValue = loyaltySettings.pointValue || 1;
    if (customer.loyaltyPoints >= loyaltySettings.minRedeemPoints && customer.loyaltyPoints >= requestedPoints) {
      const maxUsefulPoints = Math.ceil(preLoyaltyTotal / pointValue);
      pointsRedeemed = Math.min(requestedPoints, maxUsefulPoints);
      loyaltyDiscount = round2(Math.min(preLoyaltyTotal, pointsRedeemed * pointValue));
      customer.loyaltyPoints -= pointsRedeemed;
    }
  }

  const totalDiscounts = round2(itemDiscountTotal + safeCartDiscount + couponDiscount + loyaltyDiscount);
  let preliminaryTotal = round2(subtotal - totalDiscounts + taxExclusiveAddon);
  if (preliminaryTotal < 0) preliminaryTotal = 0;

  const shouldRoundOff = settings?.invoice?.roundOff ?? true;
  const grandTotal = shouldRoundOff ? Math.round(preliminaryTotal) : round2(preliminaryTotal);
  const roundOff = round2(grandTotal - preliminaryTotal);

  let tenderedTotal = 0;
  const validatedPayments = [];

  for (const p of payments) {
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    tenderedTotal += amt;
    validatedPayments.push({
      method: p.method || 'cash',
      amount: round2(amt),
      reference: p.reference || '',
    });
  }

  tenderedTotal = round2(tenderedTotal);
  let paidAmount = tenderedTotal;
  let balanceDue = 0;
  let changeDue = 0;

  if (paidAmount >= grandTotal) {
    changeDue = round2(paidAmount - grandTotal);
    paidAmount = grandTotal;
  } else {
    balanceDue = round2(grandTotal - paidAmount);
  }

  let paymentStatus = 'unpaid';
  if (paidAmount >= grandTotal) {
    paymentStatus = 'paid';
  } else if (paidAmount > 0) {
    paymentStatus = 'partial';
  }

  if (balanceDue > 0 && !customer) {
    throw ApiError.badRequest('Credit sale with unpaid balance requires a registered customer');
  }

  sale.branch = resolvedBranchId;
  sale.warehouse = warehouseId;
  sale.customer = customer?._id;
  sale.customerName = customer?.name || customerName;
  sale.customerPhone = customer?.phone || customerPhone;
  sale.priceType = priceType;
  sale.items = processedItems;
  sale.subtotal = round2(subtotal);
  sale.itemDiscountTotal = round2(itemDiscountTotal);
  sale.cartDiscount = safeCartDiscount;
  sale.couponCode = appliedCouponCode;
  sale.couponDiscount = couponDiscount;
  sale.loyaltyPointsRedeemed = pointsRedeemed;
  sale.loyaltyDiscount = loyaltyDiscount;
  sale.taxableTotal = round2(taxableTotal);
  sale.taxTotal = round2(taxTotal);
  sale.roundOff = roundOff;
  sale.grandTotal = grandTotal;
  sale.paidAmount = paidAmount;
  sale.balanceDue = balanceDue;
  sale.changeDue = changeDue;
  sale.paymentStatus = paymentStatus;
  sale.status = 'completed';
  sale.payments = validatedPayments;
  sale.cogsTotal = round2(cogsTotal);
  sale.notes = notes;
  sale.pointsEarned = 0;

  for (const line of processedItems) {
    await adjustStock({
      variantId: line.variant,
      warehouseId,
      quantity: -line.quantity,
      type: 'sale',
      reason: `Sale ${invoiceNo}`,
      batchNo: line.batchNo || '',
      unitCost: line.unitCost,
      refModel: 'Sale',
      refId: sale._id,
      refNumber: invoiceNo,
      user,
      session,
    });
  }

  let remainingToCapture = paidAmount;
  for (let idx = 0; idx < sale.payments.length; idx++) {
    if (remainingToCapture <= 0) break;
    const vp = sale.payments[idx];
    const capturedAmt = round2(Math.min(vp.amount, remainingToCapture));
    if (capturedAmt <= 0) continue;
    remainingToCapture = round2(remainingToCapture - capturedAmt);

    const payNumber = await getNextSequence('paymentPrefix', 'PAY-');
    const payRecord = new Payment({
      number: payNumber,
      kind: 'sale_payment',
      direction: 'in',
      method: vp.method,
      amount: capturedAmt,
      reference: vp.reference,
      customer: customer?._id,
      sale: sale._id,
      branch: resolvedBranchId,
      allocations: [{ sale: sale._id, number: invoiceNo, amount: capturedAmt }],
      createdBy: user?._id || user?.id,
    });
    await payRecord.save({ session });
    sale.payments[idx].payment = payRecord._id;
  }

  if (customer) {
    customer.totalSpent = round2((customer.totalSpent || 0) + grandTotal);
    if (balanceDue > 0) {
      customer.outstandingBalance = round2((customer.outstandingBalance || 0) + balanceDue);
    }
    if (loyaltySettings.enabled && loyaltySettings.pointsPer100 > 0) {
      const earnedPoints = Math.floor((grandTotal / 100) * loyaltySettings.pointsPer100);
      customer.loyaltyPoints = (customer.loyaltyPoints || 0) + earnedPoints;
      sale.pointsEarned = earnedPoints;
    }
    await customer.save({ session });
  }

  await sale.save({ session });
  return sale;
}

export async function processSale({
  branchId,
  warehouseId,
  customerId = null,
  customerName = 'Walk-in Customer',
  customerPhone = '',
  priceType = 'retail',
  items = [],
  cartDiscount = 0,
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  payments = [],
  notes = '',
  user,
}) {
  if (!items || items.length === 0) {
    throw ApiError.badRequest('Sale must contain at least one item');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const invoiceNo = await getNextSequence('salePrefix', 'INV-');
    const sale = new Sale({
      invoiceNo,
      cashier: user?._id || user?.id,
      saleDate: new Date(),
    });

    await computeAndApplySale({
      sale,
      invoiceNo,
      branchId,
      warehouseId,
      customerId,
      customerName,
      customerPhone,
      priceType,
      items,
      cartDiscount,
      couponCode,
      loyaltyPointsToRedeem,
      payments,
      notes,
      user,
      session,
    });

    await session.commitTransaction();
    return sale;
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function updateFullSale({
  saleId,
  branchId,
  warehouseId,
  customerId = null,
  customerName = 'Walk-in Customer',
  customerPhone = '',
  priceType = 'retail',
  items = [],
  cartDiscount = 0,
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  payments = [],
  notes = '',
  user,
}) {
  if (!items || items.length === 0) {
    throw ApiError.badRequest('Sale must contain at least one item');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const existingSale = await Sale.findById(saleId).session(session);
    if (!existingSale) throw ApiError.notFound('Sale invoice not found');

    if (['returned', 'partially_returned', 'cancelled'].includes(existingSale.status)) {
      throw ApiError.badRequest(`Cannot full-edit an invoice with status "${existingSale.status}"`);
    }

    // 1. Restore previous stock deductions back into warehouse
    const targetWarehouse = warehouseId || existingSale.warehouse;
    for (const line of existingSale.items || []) {
      const qty = Number(line.quantity) || 0;
      if (qty > 0 && line.variant && existingSale.warehouse) {
        await adjustStock({
          variantId: line.variant,
          warehouseId: existingSale.warehouse,
          quantity: qty,
          type: 'adjustment_in',
          reason: `Reversal for invoice edit ${existingSale.invoiceNo}`,
          batchNo: line.batchNo || '',
          unitCost: line.unitCost || 0,
          refModel: 'Sale',
          refId: existingSale._id,
          refNumber: existingSale.invoiceNo,
          user,
          session,
        });
      }
    }

    // 2. Restore prior coupon usage count
    if (existingSale.couponCode) {
      await Coupon.findOneAndUpdate(
        { code: existingSale.couponCode, usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
        { session }
      );
    }

    // 3. Reverse prior customer totals, outstanding balance, and net points
    if (existingSale.customer) {
      const prevCustomer = await Customer.findById(existingSale.customer).session(session);
      if (prevCustomer) {
        prevCustomer.totalSpent = round2(Math.max(0, (prevCustomer.totalSpent || 0) - (existingSale.grandTotal || 0)));
        if (existingSale.balanceDue > 0) {
          prevCustomer.outstandingBalance = round2(Math.max(0, (prevCustomer.outstandingBalance || 0) - existingSale.balanceDue));
        }
        const netPointsDelta = (existingSale.pointsEarned || 0) - (existingSale.loyaltyPointsRedeemed || 0);
        prevCustomer.loyaltyPoints = Math.max(0, (prevCustomer.loyaltyPoints || 0) - netPointsDelta);
        await prevCustomer.save({ session });
      }
    }

    // 4. Delete previous payment records linked to this sale
    await Payment.deleteMany({ sale: existingSale._id }).session(session);

    // 5. Recompute & persist updated invoice cleanly keeping same invoiceNo and saleDate
    await computeAndApplySale({
      sale: existingSale,
      invoiceNo: existingSale.invoiceNo,
      branchId: branchId || existingSale.branch,
      warehouseId: targetWarehouse,
      customerId,
      customerName,
      customerPhone,
      priceType,
      items,
      cartDiscount,
      couponCode,
      loyaltyPointsToRedeem,
      payments,
      notes,
      user,
      session,
    });

    await session.commitTransaction();
    return existingSale;
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
  }
}
