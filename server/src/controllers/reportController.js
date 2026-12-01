import { getDashboardMetrics, getSalesReport, getProfitLossReport } from '../services/reportService.js';
import { ProductVariant, Sale } from '../models/index.js';
import { asyncHandler } from '../utils/ApiError.js';
import { round2, startOfDay, endOfDay } from '../utils/helpers.js';

function resolveBranchId(req) {
  if (req.user?.isMasterAdmin) {
    return req.query.branch || null;
  }
  return req.user?.branch || null;
}

function csvCell(val) {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export const getDashboard = asyncHandler(async (req, res) => {
  const branchId = resolveBranchId(req);
  const data = await getDashboardMetrics(branchId);
  res.json({ success: true, data });
});

export const getSalesAnalytics = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const branchId = resolveBranchId(req);
  const data = await getSalesReport({ from, to, branchId });
  res.json({ success: true, data });
});

export const getProfitLoss = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const branchId = resolveBranchId(req);
  const data = await getProfitLossReport({ from, to, branchId });
  res.json({ success: true, data });
});

export const getInventoryValuation = asyncHandler(async (_req, res) => {
  const variants = await ProductVariant.find({ isActive: true })
    .populate({ path: 'product', populate: { path: 'brand category' } });

  let totalQty = 0;
  let totalCost = 0;
  let totalRetail = 0;

  const items = variants
    .filter((v) => v.product)
    .map((v) => {
      const qty = v.currentStock || 0;
      const cost = v.avgCost || v.purchaseCost || 0;
      const retail = v.retailPrice || 0;
      const totalCostVal = qty * cost;
      const totalRetailVal = qty * retail;

      totalQty += qty;
      totalCost += totalCostVal;
      totalRetail += totalRetailVal;

      return {
        id: v._id,
        name: v.product?.name,
        brand: v.product?.brand?.name,
        sku: v.sku,
        sizeMl: v.sizeMl,
        concentration: v.concentration,
        stock: qty,
        minStock: v.minStock,
        unitCost: round2(cost),
        unitRetail: round2(retail),
        totalCostValue: round2(totalCostVal),
        totalRetailValue: round2(totalRetailVal),
        potentialProfit: round2(totalRetailVal - totalCostVal),
      };
    });

  res.json({
    success: true,
    data: {
      summary: {
        totalVariants: items.length,
        totalQty,
        totalCostValuation: round2(totalCost),
        totalRetailValuation: round2(totalRetail),
        potentialGrossProfit: round2(totalRetail - totalCost),
      },
      items,
    },
  });
});

export const exportSalesCsv = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const branchId = resolveBranchId(req);
  const match = { status: { $ne: 'cancelled' } };
  if (branchId) match.branch = branchId;
  if (from || to) {
    const range = {};
    if (from) {
      const d = new Date(from);
      if (!Number.isNaN(d.getTime())) range.$gte = startOfDay(d);
    }
    if (to) {
      const d = new Date(to);
      if (!Number.isNaN(d.getTime())) range.$lte = endOfDay(d);
    }
    if (Object.keys(range).length) match.saleDate = range;
  }

  const sales = await Sale.find(match).sort({ saleDate: -1 });

  let csv = 'Invoice No,Date,Customer,Price Type,Subtotal,Discount,Tax,Grand Total,Returned,Paid,Balance,Status,Payment Status\n';
  for (const s of sales) {
    const d = new Date(s.saleDate || s.createdAt).toISOString().slice(0, 10);
    const disc = round2((s.itemDiscountTotal || 0) + (s.cartDiscount || 0) + (s.couponDiscount || 0) + (s.loyaltyDiscount || 0));
    csv += [
      csvCell(s.invoiceNo),
      csvCell(d),
      csvCell(s.customerName || 'Walk-in'),
      csvCell(s.priceType || 'retail'),
      round2(s.subtotal || 0),
      disc,
      round2(s.taxTotal || 0),
      round2(s.grandTotal || 0),
      round2(s.returnedValue || 0),
      round2(s.paidAmount || 0),
      round2(s.balanceDue || 0),
      csvCell(s.status || 'completed'),
      csvCell(s.paymentStatus || 'paid'),
    ].join(',') + '\n';
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sales_report.csv"');
  res.send(csv);
});
