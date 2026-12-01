import mongoose from 'mongoose';
import { Payment, CashClosing, Customer, Supplier, Branch, Sale, Purchase } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, dateRange, round2 } from '../utils/helpers.js';
import { recordCustomerPayment, recordSupplierPayment, calculateDailyCashSummary } from '../services/paymentService.js';
import { logAudit } from '../services/notificationService.js';

export const getPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { ...dateRange(req.query, 'date') };

  if (req.query.kind) filter.kind = req.query.kind;
  if (req.query.direction) filter.direction = req.query.direction;
  if (req.query.method) filter.method = req.query.method;
  if (req.query.customer) filter.customer = req.query.customer;
  if (req.query.supplier) filter.supplier = req.query.supplier;
  if (req.query.branch) filter.branch = req.query.branch;

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit)
      .populate('customer supplier createdBy branch'),
    Payment.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(payments, total, { page, limit }) });
});

export const createCustomerPayment = asyncHandler(async (req, res) => {
  const { customerId, amount, method, reference, saleId, branchId, notes } = req.body;
  if (!customerId || !amount || !method) {
    throw ApiError.badRequest('Customer, amount, and payment method are required');
  }

  const payment = await recordCustomerPayment({
    customerId,
    amount,
    method,
    reference,
    saleId,
    branchId: branchId || req.user?.branch,
    user: req.user,
    notes,
  });

  await logAudit({
    user: req.user,
    action: 'customer_payment',
    module: 'payments',
    entityId: payment._id,
    entityRef: payment.number,
    description: `Received customer payment of Rs. ${payment.amount} via ${method}`,
    req,
  });

  res.status(201).json({ success: true, message: 'Customer payment recorded', data: { payment } });
});

export const createSupplierPayment = asyncHandler(async (req, res) => {
  const { supplierId, amount, method, reference, purchaseId, branchId, notes } = req.body;
  if (!supplierId || !amount || !method) {
    throw ApiError.badRequest('Supplier, amount, and payment method are required');
  }

  const payment = await recordSupplierPayment({
    supplierId,
    amount,
    method,
    reference,
    purchaseId,
    branchId: branchId || req.user?.branch,
    user: req.user,
    notes,
  });

  await logAudit({
    user: req.user,
    action: 'supplier_payment',
    module: 'payments',
    entityId: payment._id,
    entityRef: payment.number,
    description: `Made supplier payment of Rs. ${payment.amount} via ${method}`,
    req,
  });

  res.status(201).json({ success: true, message: 'Supplier payment recorded', data: { payment } });
});

export const getDailyCashPreview = asyncHandler(async (req, res) => {
  let branchId = req.query.branchId || req.user?.branch;
  if (!branchId) {
    const defaultBranch = (await Branch.findOne({ isDefault: true })) || (await Branch.findOne());
    if (!defaultBranch) throw ApiError.badRequest('Branch is required');
    branchId = defaultBranch._id;
  }

  const summary = await calculateDailyCashSummary({
    branchId,
    date: req.query.date ? new Date(req.query.date) : new Date(),
  });

  res.json({ success: true, data: summary });
});

export const submitCashClosing = asyncHandler(async (req, res) => {
  const { branchId, date, openingCash = 0, countedCash, notes } = req.body;
  if (countedCash == null || countedCash === '') {
    throw ApiError.badRequest('Counted physical cash is required');
  }

  let resolvedBranchId = branchId || req.user?.branch;
  if (!resolvedBranchId) {
    const defaultBranch = (await Branch.findOne({ isDefault: true })) || (await Branch.findOne());
    if (!defaultBranch) throw ApiError.badRequest('Branch is required');
    resolvedBranchId = defaultBranch._id;
  }

  const targetDate = date ? new Date(date) : new Date();
  const summary = await calculateDailyCashSummary({ branchId: resolvedBranchId, date: targetDate });

  const existing = await CashClosing.findOne({ branch: resolvedBranchId, date: summary.date });
  if (existing) {
    throw ApiError.conflict('Daily cash closing for this branch and date has already been submitted');
  }

  const openNum = round2(Number(openingCash) || 0);
  const countedNum = round2(Number(countedCash));
  const totalExpected = round2(summary.expectedCash + openNum);
  const difference = round2(countedNum - totalExpected);

  const closing = new CashClosing({
    date: summary.date,
    branch: resolvedBranchId,
    openingCash: openNum,
    cashIn: summary.cashIn,
    cashOut: summary.cashOut,
    expensesCash: summary.expensesCash,
    expectedCash: totalExpected,
    countedCash: countedNum,
    difference,
    byMethod: summary.byMethod,
    notes,
    closedBy: req.user?._id,
  });

  await closing.save();

  res.status(201).json({ success: true, message: 'Daily cash closing saved', data: { closing } });
});

export const getCashClosings = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const [closings, total] = await Promise.all([
    CashClosing.find()
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit)
      .populate('branch closedBy'),
    CashClosing.countDocuments(),
  ]);

  res.json({ success: true, data: paged(closings, total, { page, limit }) });
});

export const deletePayment = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const payment = await Payment.findById(id).session(session);
    if (!payment) throw ApiError.notFound('Payment record not found');

    // Reverse allocations on linked sales/purchases
    for (const alloc of payment.allocations || []) {
      if (alloc.sale && alloc.amount > 0) {
        const sale = await Sale.findById(alloc.sale).session(session);
        if (sale) {
          sale.paidAmount = round2(Math.max(0, (sale.paidAmount || 0) - alloc.amount));
          sale.balanceDue = round2((sale.balanceDue || 0) + alloc.amount);
          sale.paymentStatus = sale.paidAmount <= 0 ? 'unpaid' : sale.balanceDue <= 0 ? 'paid' : 'partial';
          await sale.save({ session });
        }
      }
      if (alloc.purchase && alloc.amount > 0) {
        const po = await Purchase.findById(alloc.purchase).session(session);
        if (po) {
          po.paidAmount = round2(Math.max(0, (po.paidAmount || 0) - alloc.amount));
          po.balanceDue = round2((po.balanceDue || 0) + alloc.amount);
          po.paymentStatus = po.paidAmount <= 0 ? 'unpaid' : po.balanceDue <= 0 ? 'paid' : 'partial';
          await po.save({ session });
        }
      }
    }

    // Restore customer / supplier outstanding balances
    if (payment.kind === 'customer_receipt' && payment.customer) {
      const customer = await Customer.findById(payment.customer).session(session);
      if (customer) {
        customer.outstandingBalance = round2((customer.outstandingBalance || 0) + payment.amount);
        await customer.save({ session });
      }
    } else if (payment.kind === 'supplier_payment' && payment.supplier) {
      const supplier = await Supplier.findById(payment.supplier).session(session);
      if (supplier) {
        supplier.outstandingBalance = round2((supplier.outstandingBalance || 0) + payment.amount);
        await supplier.save({ session });
      }
    }

    await Payment.findByIdAndDelete(id).session(session);
    await session.commitTransaction();
    session.endSession();

    await logAudit({
      user: req.user,
      action: 'delete_payment',
      module: 'payments',
      entityId: id,
      entityRef: payment.number,
      description: `Deleted payment ${payment.number} and reversed ledger balances`,
      req,
    });

    res.json({ success: true, message: 'Payment record deleted and balances updated' });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});
