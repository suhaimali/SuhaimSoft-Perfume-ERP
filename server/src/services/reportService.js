import mongoose from 'mongoose';
import { Product, ProductVariant, Brand, Supplier, Customer, Sale, Purchase, Expense, InventoryTransaction } from '../models/index.js';
import { startOfDay, endOfDay, round2 } from '../utils/helpers.js';

function toBranchObjectId(branchId) {
  if (!branchId) return null;
  if (branchId instanceof mongoose.Types.ObjectId) return branchId;
  if (mongoose.Types.ObjectId.isValid(branchId)) {
    return new mongoose.Types.ObjectId(branchId);
  }
  return null;
}

const netRevenueExpr = { $max: [0, { $subtract: ['$grandTotal', { $ifNull: ['$returnedValue', 0] }] }] };

export async function getDashboardMetrics(branchId = null) {
  const branchObjId = toBranchObjectId(branchId);
  const branchFilter = branchObjId ? { branch: branchObjId } : {};

  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  // Parallel counts and aggregations
  const [
    totalProducts,
    totalVariants,
    totalBrands,
    totalSuppliers,
    totalCustomers,
    stockAgg,
    lowStockCount,
    outOfStockCount,
    todaySalesAgg,
    monthSalesAgg,
    purchasesAgg,
    receivablesAgg,
    payablesAgg,
    recentSales,
    recentPurchases,
    recentMovements,
  ] = await Promise.all([
    Product.countDocuments({ isActive: true }),
    ProductVariant.countDocuments({ isActive: true }),
    Brand.countDocuments({ isActive: true }),
    Supplier.countDocuments({ isActive: true }),
    Customer.countDocuments({ isActive: true }),

    // Total Stock and Valuation
    ProductVariant.aggregate([
      { $match: { isActive: true } },
      {
        $group: {
          _id: null,
          totalQty: { $sum: '$currentStock' },
          totalValuationCost: {
            $sum: {
              $multiply: [
                '$currentStock',
                { $cond: [{ $gt: ['$avgCost', 0] }, '$avgCost', { $ifNull: ['$purchaseCost', 0] }] },
              ],
            },
          },
          totalValuationRetail: { $sum: { $multiply: ['$currentStock', '$retailPrice'] } },
        },
      },
    ]),

    // Low stock variants count
    ProductVariant.countDocuments({
      isActive: true,
      $expr: { $and: [{ $gt: ['$currentStock', 0] }, { $lte: ['$currentStock', '$minStock'] }] },
    }),

    // Out of stock count
    ProductVariant.countDocuments({
      isActive: true,
      currentStock: { $lte: 0 },
    }),

    // Today's Sales
    Sale.aggregate([
      { $match: { ...branchFilter, saleDate: { $gte: todayStart, $lte: todayEnd }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          revenue: { $sum: netRevenueExpr },
          cogs: { $sum: '$cogsTotal' },
          received: { $sum: '$paidAmount' },
        },
      },
    ]),

    // Month's Sales
    Sale.aggregate([
      { $match: { ...branchFilter, saleDate: { $gte: monthStart }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          revenue: { $sum: netRevenueExpr },
          cogs: { $sum: '$cogsTotal' },
          received: { $sum: '$paidAmount' },
        },
      },
    ]),

    // Total Purchases (Received value)
    Purchase.aggregate([
      { $match: { ...branchFilter, status: { $in: ['received', 'partially_received'] } } },
      {
        $group: {
          _id: null,
          totalValue: { $sum: '$receivedValue' },
          totalPaid: { $sum: '$paidAmount' },
          totalDue: { $sum: '$balanceDue' },
        },
      },
    ]),

    // Outstanding customer payments (Accounts Receivable)
    Customer.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, totalDue: { $sum: '$outstandingBalance' } } },
    ]),

    // Outstanding supplier dues (Accounts Payable)
    Supplier.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, totalDue: { $sum: '$outstandingBalance' } } },
    ]),

    // Recent 5 sales
    Sale.find({ ...branchFilter, status: { $ne: 'cancelled' } })
      .sort({ saleDate: -1 })
      .limit(5)
      .populate('cashier', 'name')
      .lean(),

    // Recent 5 purchases
    Purchase.find(branchFilter)
      .sort({ orderDate: -1 })
      .limit(5)
      .populate('supplier', 'name')
      .lean(),

    // Recent 6 stock movements
    InventoryTransaction.find(branchFilter)
      .sort({ createdAt: -1 })
      .limit(6)
      .populate('product', 'name')
      .populate('variant', 'sku sizeMl')
      .populate('warehouse', 'name')
      .lean(),
  ]);

  const today = todaySalesAgg[0] || { count: 0, revenue: 0, cogs: 0, received: 0 };
  const month = monthSalesAgg[0] || { count: 0, revenue: 0, cogs: 0, received: 0 };
  const purchase = purchasesAgg[0] || { totalValue: 0, totalPaid: 0, totalDue: 0 };
  const stock = stockAgg[0] || { totalQty: 0, totalValuationCost: 0, totalValuationRetail: 0 };

  // Calculate gross profit for month
  const monthGrossProfit = round2(month.revenue - month.cogs);

  // Top 5 Best-Selling perfumes this month (net of returned quantities)
  const bestSellers = await Sale.aggregate([
    { $match: { ...branchFilter, saleDate: { $gte: monthStart }, status: { $ne: 'cancelled' } } },
    { $unwind: '$items' },
    {
      $addFields: {
        netQty: { $max: [0, { $subtract: ['$items.quantity', { $ifNull: ['$items.returnedQty', 0] }] }] },
      },
    },
    { $match: { netQty: { $gt: 0 } } },
    {
      $group: {
        _id: '$items.variant',
        name: { $first: '$items.name' },
        sku: { $first: '$items.sku' },
        quantitySold: { $sum: '$netQty' },
        revenue: {
          $sum: {
            $cond: [
              { $gt: ['$items.quantity', 0] },
              { $multiply: [{ $divide: ['$items.lineTotal', '$items.quantity'] }, '$netQty'] },
              0,
            ],
          },
        },
      },
    },
    { $sort: { quantitySold: -1 } },
    { $limit: 5 },
  ]);

  // Last 6 months revenue trend (setDate(1) BEFORE setMonth to prevent 29th-31st month rollover)
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setHours(0, 0, 0, 0);
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);

  const monthlyTrend = await Sale.aggregate([
    { $match: { ...branchFilter, saleDate: { $gte: sixMonthsAgo }, status: { $ne: 'cancelled' } } },
    {
      $group: {
        _id: {
          year: { $year: '$saleDate' },
          month: { $month: '$saleDate' },
        },
        sales: { $sum: netRevenueExpr },
        cogs: { $sum: '$cogsTotal' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.year': 1, '_id.month': 1 } },
  ]);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const formattedTrend = monthlyTrend.map((m) => ({
    name: `${monthNames[m._id.month - 1]} ${m._id.year}`,
    sales: round2(m.sales),
    profit: round2(m.sales - m.cogs),
    orders: m.count,
  }));

  return {
    overview: {
      totalProducts,
      totalVariants,
      totalBrands,
      totalSuppliers,
      totalCustomers,
      totalStockQty: stock.totalQty,
      valuationCost: round2(stock.totalValuationCost),
      valuationRetail: round2(stock.totalValuationRetail),
      lowStockCount,
      outOfStockCount,
    },
    sales: {
      todayRevenue: round2(today.revenue),
      todayOrders: today.count,
      todayReceived: round2(today.received),
      monthRevenue: round2(month.revenue),
      monthOrders: month.count,
      monthGrossProfit,
    },
    purchases: {
      totalValue: round2(purchase.totalValue),
      totalPaid: round2(purchase.totalPaid),
      balanceDue: round2(purchase.totalDue),
    },
    finances: {
      receivables: round2(receivablesAgg[0]?.totalDue || 0),
      payables: round2(payablesAgg[0]?.totalDue || 0),
    },
    bestSellers: bestSellers.map((b) => ({ ...b, revenue: round2(b.revenue) })),
    monthlyTrend: formattedTrend,
    recentSales,
    recentPurchases,
    recentMovements,
  };
}

export async function getSalesReport({ from, to, branchId }) {
  const branchObjId = toBranchObjectId(branchId);
  const match = { status: { $ne: 'cancelled' } };
  if (branchObjId) match.branch = branchObjId;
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

  const sales = await Sale.find(match).sort({ saleDate: -1 }).populate('customer cashier branch');
  const totals = sales.reduce(
    (acc, s) => {
      const netSale = Math.max(0, (s.grandTotal || 0) - (s.returnedValue || 0));
      acc.totalSales += netSale;
      acc.totalTax += s.taxTotal || 0;
      acc.totalDiscount += (s.itemDiscountTotal || 0) + (s.cartDiscount || 0) + (s.couponDiscount || 0) + (s.loyaltyDiscount || 0);
      acc.totalPaid += s.paidAmount || 0;
      acc.totalBalance += s.balanceDue || 0;
      acc.totalCogs += s.cogsTotal || 0;
      return acc;
    },
    { totalSales: 0, totalTax: 0, totalDiscount: 0, totalPaid: 0, totalBalance: 0, totalCogs: 0 }
  );

  totals.totalSales = round2(totals.totalSales);
  totals.totalTax = round2(totals.totalTax);
  totals.totalDiscount = round2(totals.totalDiscount);
  totals.totalPaid = round2(totals.totalPaid);
  totals.totalBalance = round2(totals.totalBalance);
  totals.totalCogs = round2(totals.totalCogs);
  totals.grossProfit = round2(totals.totalSales - totals.totalCogs);
  totals.count = sales.length;

  return { sales, totals };
}

export async function getProfitLossReport({ from, to, branchId }) {
  const branchObjId = toBranchObjectId(branchId);
  const dateFilter = {};
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) dateFilter.$gte = startOfDay(d);
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) dateFilter.$lte = endOfDay(d);
  }

  const saleMatch = { status: { $ne: 'cancelled' } };
  const expMatch = { isArchived: false };
  if (branchObjId) {
    saleMatch.branch = branchObjId;
    expMatch.branch = branchObjId;
  }
  if (Object.keys(dateFilter).length) {
    saleMatch.saleDate = dateFilter;
    expMatch.date = dateFilter;
  }

  const [salesAgg, expensesAgg] = await Promise.all([
    Sale.aggregate([
      { $match: saleMatch },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: netRevenueExpr },
          totalCogs: { $sum: '$cogsTotal' },
          totalTax: { $sum: '$taxTotal' },
          totalDiscounts: { $sum: { $add: ['$itemDiscountTotal', '$cartDiscount', '$couponDiscount', '$loyaltyDiscount'] } },
        },
      },
    ]),
    Expense.aggregate([
      { $match: expMatch },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
        },
      },
    ]),
  ]);

  const s = salesAgg[0] || { totalRevenue: 0, totalCogs: 0, totalTax: 0, totalDiscounts: 0 };
  const revenue = round2(s.totalRevenue);
  const cogs = round2(s.totalCogs);
  const grossProfit = round2(revenue - cogs);

  const expensesByCategory = expensesAgg.map((e) => ({ category: e._id, amount: round2(e.total) }));
  const totalOperatingExpenses = round2(expensesByCategory.reduce((sum, e) => sum + e.amount, 0));
  const netProfit = round2(grossProfit - totalOperatingExpenses);

  return {
    revenue,
    cogs,
    grossProfit,
    grossMarginPercent: revenue > 0 ? round2((grossProfit / revenue) * 100) : 0,
    expensesByCategory,
    totalOperatingExpenses,
    netProfit,
    netMarginPercent: revenue > 0 ? round2((netProfit / revenue) * 100) : 0,
  };
}
