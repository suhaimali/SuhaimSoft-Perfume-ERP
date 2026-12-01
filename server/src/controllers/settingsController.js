import { BusinessSetting, Coupon } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { logAudit } from '../services/notificationService.js';

const toPlain = (subdoc) => (subdoc && typeof subdoc.toObject === 'function' ? subdoc.toObject() : subdoc || {});

const optionalNum = (val) => {
  if (val === '' || val === null || val === undefined) return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
};

const normalizeDiscountType = (t) => (t === 'flat' ? 'fixed' : t);

export const getSettings = asyncHandler(async (_req, res) => {
  let settings = await BusinessSetting.findOne({ key: 'default' });
  if (!settings) {
    settings = await BusinessSetting.create({ key: 'default' });
  }
  res.json({ success: true, data: { settings } });
});

export const updateSettings = asyncHandler(async (req, res) => {
  let settings = await BusinessSetting.findOne({ key: 'default' });
  if (!settings) {
    settings = new BusinessSetting({ key: 'default' });
  }

  // Deep update sections safely converting Mongoose subdocuments to plain objects first
  if (req.body.business) settings.business = { ...toPlain(settings.business), ...req.body.business };
  if (req.body.currency) settings.currency = req.body.currency;
  if (req.body.currencySymbol) settings.currencySymbol = req.body.currencySymbol;
  if (req.body.timezone) settings.timezone = req.body.timezone;
  if (req.body.dateFormat) settings.dateFormat = req.body.dateFormat;
  if (req.body.tax) settings.tax = { ...toPlain(settings.tax), ...req.body.tax };
  if (req.body.invoice) settings.invoice = { ...toPlain(settings.invoice), ...req.body.invoice };
  if (req.body.paymentMethods) settings.paymentMethods = req.body.paymentMethods;
  if (req.body.stock) settings.stock = { ...toPlain(settings.stock), ...req.body.stock };
  if (req.body.loyalty) settings.loyalty = { ...toPlain(settings.loyalty), ...req.body.loyalty };
  if (req.body.security) settings.security = { ...toPlain(settings.security), ...req.body.security };

  await settings.save();

  await logAudit({
    user: req.user,
    action: 'update_settings',
    module: 'settings',
    description: 'Updated business settings configuration',
    req,
  });

  res.json({ success: true, message: 'Settings saved successfully', data: { settings } });
});

// COUPONS & OFFERS
export const getCoupons = asyncHandler(async (_req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 });
  res.json({ success: true, data: { coupons } });
});

export const createCoupon = asyncHandler(async (req, res) => {
  const { code, name, kind, description, discountType, value, minPurchase, maxDiscount, validFrom, validTo, usageLimit } = req.body;
  if (!code || !name || !discountType || value == null || value === '') {
    throw ApiError.badRequest('Code, name, discount type, and value are required');
  }

  const normalizedType = normalizeDiscountType(discountType);
  const numValue = Number(value);
  if (normalizedType === 'percent' && (numValue <= 0 || numValue > 100)) {
    throw ApiError.badRequest('Percentage discount must be between 1 and 100');
  }

  const coupon = new Coupon({
    code: String(code).trim().toUpperCase(),
    name,
    kind: kind || 'coupon',
    description,
    discountType: normalizedType,
    value: numValue,
    minPurchase: Number(minPurchase) || 0,
    maxDiscount: optionalNum(maxDiscount),
    validFrom: validFrom ? new Date(validFrom) : undefined,
    validTo: validTo ? new Date(validTo) : undefined,
    usageLimit: optionalNum(usageLimit),
  });

  await coupon.save();
  res.status(201).json({ success: true, message: 'Coupon created successfully', data: { coupon } });
});

export const updateCoupon = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const payload = {};
  const unset = {};

  if (req.body.code !== undefined) payload.code = String(req.body.code).trim().toUpperCase();
  if (req.body.name !== undefined) payload.name = req.body.name;
  if (req.body.kind !== undefined) payload.kind = req.body.kind;
  if (req.body.description !== undefined) payload.description = req.body.description;
  if (req.body.discountType !== undefined) payload.discountType = normalizeDiscountType(req.body.discountType);
  if (req.body.value !== undefined) payload.value = Number(req.body.value);
  if (req.body.minPurchase !== undefined) payload.minPurchase = Number(req.body.minPurchase) || 0;
  if (req.body.isActive !== undefined) payload.isActive = req.body.isActive;
  if (req.body.customerType !== undefined) payload.customerType = req.body.customerType;

  if (req.body.maxDiscount === '' || req.body.maxDiscount === null) {
    unset.maxDiscount = 1;
  } else if (req.body.maxDiscount !== undefined) {
    payload.maxDiscount = Number(req.body.maxDiscount);
  }

  if (req.body.usageLimit === '' || req.body.usageLimit === null) {
    unset.usageLimit = 1;
  } else if (req.body.usageLimit !== undefined) {
    payload.usageLimit = Number(req.body.usageLimit);
  }

  if (req.body.validFrom !== undefined) payload.validFrom = req.body.validFrom ? new Date(req.body.validFrom) : undefined;
  if (req.body.validTo !== undefined) payload.validTo = req.body.validTo ? new Date(req.body.validTo) : undefined;

  if (payload.discountType === 'percent' && payload.value != null && (payload.value <= 0 || payload.value > 100)) {
    throw ApiError.badRequest('Percentage discount must be between 1 and 100');
  }

  const updateOp = { $set: payload };
  if (Object.keys(unset).length > 0) updateOp.$unset = unset;

  const coupon = await Coupon.findByIdAndUpdate(id, updateOp, { new: true, runValidators: true });
  if (!coupon) throw ApiError.notFound('Coupon not found');

  res.json({ success: true, message: 'Coupon updated successfully', data: { coupon } });
});

export const deleteCoupon = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const coupon = await Coupon.findByIdAndDelete(id);
  if (!coupon) throw ApiError.notFound('Coupon not found');

  res.json({ success: true, message: 'Coupon deleted successfully' });
});
