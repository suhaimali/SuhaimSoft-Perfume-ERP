import mongoose from 'mongoose';
import { Sale, Customer, Warehouse, Return, Payment } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, dateRange, round2, escapeRegex } from '../utils/helpers.js';
import { processSale, updateFullSale } from '../services/saleService.js';
import { adjustStock } from '../services/inventoryService.js';
import { getNextSequence } from '../services/sequenceService.js';
import { generateInvoicePdf } from '../services/pdfService.js';
import { logAudit } from '../services/notificationService.js';

export const getSales = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...dateRange(req.query, 'saleDate') };

  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ invoiceNo: rx }, { customerName: rx }, { customerPhone: rx }];
  }
  if (req.query.customer) filter.customer = req.query.customer;
  if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
  if (req.query.branch) filter.branch = req.query.branch;

  const [sales, total] = await Promise.all([
    Sale.find(filter)
      .sort({ saleDate: -1 })
      .skip(skip)
      .limit(limit)
      .populate('customer cashier branch warehouse'),
    Sale.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(sales, total, { page, limit }) });
});

export const getSaleById = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id)
    .populate('customer cashier branch warehouse')
    .populate('items.product items.variant');

  if (!sale) throw ApiError.notFound('Sale invoice not found');
  res.json({ success: true, data: { sale } });
});

export const createPosSale = asyncHandler(async (req, res) => {
  const {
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
    paymentMethod,
    paymentReference,
    amountPaid,
    notes,
  } = req.body;

  let whId = warehouseId;
  let defaultWh = null;
  if (!whId) {
    defaultWh = (await Warehouse.findOne({ isDefault: true })) || (await Warehouse.findOne());
    whId = defaultWh?._id;
  } else {
    defaultWh = await Warehouse.findById(whId);
  }
  if (!whId || !defaultWh) throw ApiError.badRequest('No warehouse configured for inventory deduction');

  // Support both structured `payments` array and single-payment legacy payload fields
  let normalizedPayments = Array.isArray(payments) ? payments : [];
  if (normalizedPayments.length === 0 && paymentMethod && amountPaid != null && Number(amountPaid) > 0) {
    normalizedPayments = [
      {
        method: paymentMethod,
        amount: Number(amountPaid),
        reference: paymentReference || '',
      },
    ];
  }

  const sale = await processSale({
    branchId: branchId || req.user?.branch || defaultWh.branch,
    warehouseId: whId,
    customerId,
    customerName,
    customerPhone,
    priceType: priceType || 'retail',
    items,
    cartDiscount,
    couponCode,
    loyaltyPointsToRedeem,
    payments: normalizedPayments,
    notes,
    user: req.user,
  });

  await logAudit({
    user: req.user,
    action: 'pos_sale',
    module: 'sales',
    entityId: sale._id,
    entityRef: sale.invoiceNo,
    description: `Created invoice ${sale.invoiceNo} for Rs. ${sale.grandTotal} (${sale.paymentStatus})`,
    req,
  });

  res.status(201).json({ success: true, message: 'Sale completed successfully', data: { sale } });
});

export const updateSale = asyncHandler(async (req, res) => {
  const { id } = req.params;

  if (Array.isArray(req.body.items) && req.body.items.length > 0) {
    const {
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
      paymentMethod,
      paymentReference,
      amountPaid,
      notes,
    } = req.body;

    let normalizedPayments = payments;
    if (!normalizedPayments && (amountPaid !== undefined || paymentMethod)) {
      normalizedPayments = [
        {
          method: paymentMethod || 'cash',
          amount: Number(amountPaid) || 0,
          reference: paymentReference || '',
        },
      ];
    }

    const updatedSale = await updateFullSale({
      saleId: id,
      branchId,
      warehouseId,
      customerId,
      customerName,
      customerPhone,
      priceType: priceType || 'retail',
      items,
      cartDiscount,
      couponCode,
      loyaltyPointsToRedeem,
      payments: normalizedPayments,
      notes,
      user: req.user,
    });

    const populated = await Sale.findById(updatedSale._id)
      .populate('customer cashier branch warehouse')
      .populate('items.product items.variant');

    await logAudit({
      user: req.user,
      action: 'update_sale',
      module: 'sales',
      entityId: updatedSale._id,
      entityRef: updatedSale.invoiceNo,
      description: `Updated invoice ${updatedSale.invoiceNo} (total: Rs. ${updatedSale.grandTotal})`,
      req,
    });

    return res.json({
      success: true,
      message: 'Sale invoice updated successfully',
      data: { sale: populated },
    });
  }

  const { paymentStatus, notes, customerName, customerPhone, paymentMethod } = req.body;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const sale = await Sale.findById(id).session(session);
    if (!sale) throw ApiError.notFound('Sale invoice not found');

    const prevBalanceDue = sale.balanceDue || 0;

    if (notes !== undefined) sale.notes = notes;
    if (customerName !== undefined) sale.customerName = customerName;
    if (customerPhone !== undefined) sale.customerPhone = customerPhone;

    if (paymentMethod) {
      if (sale.payments && sale.payments.length > 0) {
        sale.payments[0].method = paymentMethod;
        if (sale.payments[0].payment) {
          await Payment.findByIdAndUpdate(sale.payments[0].payment, { method: paymentMethod }, { session });
        }
      } else if (sale.paidAmount > 0) {
        sale.payments = [{ method: paymentMethod, amount: sale.paidAmount, reference: '' }];
      }
    }

    if (paymentStatus && paymentStatus !== sale.paymentStatus) {
      const netCollectable = round2(Math.max(0, (sale.grandTotal || 0) - (sale.returnedValue || 0)));
      if (paymentStatus === 'paid') {
        sale.paidAmount = netCollectable;
        sale.balanceDue = 0;
        sale.paymentStatus = 'paid';
      } else if (paymentStatus === 'unpaid') {
        if (!sale.customer) {
          throw ApiError.badRequest('Only sales linked to a registered customer can be marked unpaid');
        }
        sale.paidAmount = 0;
        sale.balanceDue = netCollectable;
        sale.paymentStatus = 'unpaid';
      } else if (paymentStatus === 'partial') {
        if (!sale.customer) {
          throw ApiError.badRequest('Only sales linked to a registered customer can be marked partial');
        }
        sale.paymentStatus = 'partial';
      }

      const balanceDelta = round2((sale.balanceDue || 0) - prevBalanceDue);
      if (balanceDelta !== 0 && sale.customer) {
        const customer = await Customer.findById(sale.customer).session(session);
        if (customer) {
          customer.outstandingBalance = round2(Math.max(0, (customer.outstandingBalance || 0) + balanceDelta));
          await customer.save({ session });
        }
      }
    }

    await sale.save({ session });
    await session.commitTransaction();
    session.endSession();

    const populated = await Sale.findById(id).populate('customer cashier branch warehouse');

    await logAudit({
      user: req.user,
      action: 'update_sale',
      module: 'sales',
      entityId: sale._id,
      entityRef: sale.invoiceNo,
      description: `Updated invoice ${sale.invoiceNo} status to ${sale.paymentStatus}`,
      req,
    });

    res.json({ success: true, message: 'Sale invoice updated successfully', data: { sale: populated } });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

export const deleteSale = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const sale = await Sale.findById(id).session(session);
    if (!sale) throw ApiError.notFound('Sale invoice not found');

    // Restore remaining unreturned stock back to warehouse
    for (const line of sale.items || []) {
      const unreturnedQty = (line.quantity || 0) - (line.returnedQty || 0);
      if (unreturnedQty > 0 && line.variant && sale.warehouse) {
        await adjustStock({
          variantId: line.variant,
          warehouseId: sale.warehouse,
          quantity: unreturnedQty,
          type: 'adjustment_in',
          reason: `Reversal for deleted invoice ${sale.invoiceNo}`,
          unitCost: line.unitCost || 0,
          refModel: 'Sale',
          refId: sale._id,
          refNumber: sale.invoiceNo,
          user: req.user,
          session,
        });
      }
    }

    // Reverse customer outstanding balance, totalSpent, and loyalty points
    if (sale.customer) {
      const customer = await Customer.findById(sale.customer).session(session);
      if (customer) {
        const netSale = round2(Math.max(0, (sale.grandTotal || 0) - (sale.returnedValue || 0)));
        customer.totalSpent = round2(Math.max(0, (customer.totalSpent || 0) - netSale));
        if (sale.balanceDue > 0) {
          customer.outstandingBalance = round2(Math.max(0, (customer.outstandingBalance || 0) - sale.balanceDue));
        }
        const netPointsDelta = (sale.pointsEarned || 0) - (sale.loyaltyPointsRedeemed || 0);
        customer.loyaltyPoints = Math.max(0, (customer.loyaltyPoints || 0) - netPointsDelta);
        await customer.save({ session });
      }
    }

    // Remove payment records tied directly to this sale
    await Payment.deleteMany({ sale: sale._id }).session(session);
    await Sale.findByIdAndDelete(id).session(session);

    await session.commitTransaction();
    session.endSession();

    await logAudit({
      user: req.user,
      action: 'delete_sale',
      module: 'sales',
      entityId: id,
      entityRef: sale.invoiceNo,
      description: `Deleted sale invoice ${sale.invoiceNo} and restored inventory`,
      req,
    });

    res.json({ success: true, message: 'Sale invoice deleted and stock restored' });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

export const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const sale = await Sale.findById(req.params.id).populate('customer branch');
  if (!sale) throw ApiError.notFound('Sale invoice not found');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Invoice-${sale.invoiceNo}.pdf"`);

  await generateInvoicePdf(sale, res);
});

export const processSaleReturn = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { items, reason, refundMethod = 'cash' } = req.body;

  if (!items || !items.length) {
    throw ApiError.badRequest('At least one item must be returned');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const sale = await Sale.findById(id).session(session);
    if (!sale) throw ApiError.notFound('Sale invoice not found');
    if (sale.status === 'cancelled' || sale.status === 'returned') {
      throw ApiError.badRequest(`Cannot process return for a sale with status "${sale.status}"`);
    }

    const sumOfLineTotals = sale.items.reduce((acc, i) => acc + (i.lineTotal || 0), 0);
    // Proportional factor accounts for cart/coupon/loyalty discounts & roundOff so returns never over-refund
    const effectiveRatio = sumOfLineTotals > 0 ? Math.min(1, (sale.grandTotal || 0) / sumOfLineTotals) : 1;

    let totalReturnValue = 0;
    let totalReturnCogs = 0;
    const returnItems = [];

    for (const ret of items) {
      const line = sale.items.find((i) => String(i.variant) === String(ret.variantId));
      if (!line) throw ApiError.badRequest(`Variant ${ret.variantId} was not in original invoice`);

      const qty = Number(ret.quantity);
      const remainingReturnable = line.quantity - (line.returnedQty || 0);
      if (!Number.isInteger(qty) || qty <= 0 || qty > remainingReturnable) {
        throw ApiError.badRequest(`Invalid return quantity for ${line.name}. Max returnable: ${remainingReturnable}`);
      }

      line.returnedQty = (line.returnedQty || 0) + qty;
      const unitEffective = (line.quantity > 0 ? line.lineTotal / line.quantity : line.unitPrice) * effectiveRatio;
      const lineReturnValue = round2(qty * unitEffective);
      totalReturnValue += lineReturnValue;
      totalReturnCogs += round2(qty * (line.unitCost || 0));

      const condition = ret.condition || 'good';
      const shouldRestock = condition === 'good' && ret.restock !== false;

      returnItems.push({
        variant: line.variant,
        product: line.product,
        lineId: line._id,
        name: line.name,
        sku: line.sku,
        quantity: qty,
        unitPrice: line.unitPrice,
        lineTotal: lineReturnValue,
        unitCost: line.unitCost,
        condition,
        restock: shouldRestock,
      });

      // Only restock into sellable warehouse inventory when item condition is good and restock is enabled
      if (shouldRestock) {
        await adjustStock({
          variantId: line.variant,
          warehouseId: sale.warehouse,
          quantity: qty, // positive = stock in
          type: 'sale_return',
          reason: `Customer return on invoice ${sale.invoiceNo}`,
          unitCost: line.unitCost,
          refModel: 'Sale',
          refId: sale._id,
          refNumber: sale.invoiceNo,
          user: req.user,
          session,
        });
      }
    }

    const maxRefundableRemaining = round2(Math.max(0, (sale.grandTotal || 0) - (sale.returnedValue || 0)));
    totalReturnValue = round2(Math.min(totalReturnValue, maxRefundableRemaining));
    sale.returnedValue = round2((sale.returnedValue || 0) + totalReturnValue);
    sale.cogsTotal = round2(Math.max(0, (sale.cogsTotal || 0) - totalReturnCogs));

    // If sale had unpaid balance, reduce balance first, otherwise issue refund
    let adjustedAmount = 0;
    let refundAmount = 0;

    if (sale.balanceDue > 0) {
      adjustedAmount = Math.min(totalReturnValue, sale.balanceDue);
      sale.balanceDue = round2(sale.balanceDue - adjustedAmount);
      refundAmount = round2(totalReturnValue - adjustedAmount);
    } else {
      refundAmount = totalReturnValue;
    }

    if (refundAmount > 0) {
      sale.refundedAmount = round2((sale.refundedAmount || 0) + refundAmount);
    }

    if (sale.balanceDue === 0 && sale.paymentStatus !== 'paid') {
      sale.paymentStatus = 'paid';
    }

    // Update customer AR balance & totalSpent
    if (sale.customer) {
      const customer = await Customer.findById(sale.customer).session(session);
      if (customer) {
        if (adjustedAmount > 0) {
          customer.outstandingBalance = round2(Math.max(0, (customer.outstandingBalance || 0) - adjustedAmount));
        }
        customer.totalSpent = round2(Math.max(0, (customer.totalSpent || 0) - totalReturnValue));
        await customer.save({ session });
      }
    }

    // Check if fully returned
    const allReturned = sale.items.every((i) => (i.returnedQty || 0) >= i.quantity);
    sale.status = allReturned ? 'returned' : 'partially_returned';

    const returnNumber = await getNextSequence('returnPrefix', 'RET-');
    const returnDoc = new Return({
      number: returnNumber,
      type: 'sale',
      sale: sale._id,
      customer: sale.customer,
      branch: sale.branch,
      warehouse: sale.warehouse,
      items: returnItems,
      total: totalReturnValue,
      adjustedAmount,
      refundAmount,
      refundMethod,
      reason,
      createdBy: req.user?._id,
    });
    await returnDoc.save({ session });

    // Record refund payment out if actual money was refunded (not store credit)
    if (refundAmount > 0 && refundMethod !== 'credit') {
      const payNumber = await getNextSequence('paymentPrefix', 'PAY-');
      const refundPay = new Payment({
        number: payNumber,
        kind: 'customer_refund',
        direction: 'out',
        method: refundMethod,
        amount: refundAmount,
        customer: sale.customer,
        sale: sale._id,
        return: returnDoc._id,
        branch: sale.branch,
        notes: `Refund for return ${returnNumber}`,
        createdBy: req.user?._id,
      });
      await refundPay.save({ session });
    }

    await sale.save({ session });
    await session.commitTransaction();
    session.endSession();

    res.json({ success: true, message: 'Return processed successfully', data: { return: returnDoc, sale } });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});
