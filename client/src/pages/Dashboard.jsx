import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PerfumeBottle,
  TrendingUp,
  AlertTriangle,
  ShoppingCart,
  Users,
  DollarSign,
  Receipt,
  Boxes,
  Truck,
  Plus,
  Activity,
  Layers,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    api
      .get('/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => {
        setError(err.response?.data?.error?.message || 'Unable to load dashboard metrics from database.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .get('/dashboard')
      .then((res) => {
        if (mounted) setData(res.data.data);
      })
      .catch((err) => {
        if (mounted) {
          setError(err.response?.data?.error?.message || 'Unable to load dashboard metrics from database.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-28 bg-white rounded-2xl border border-slate-200" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="h-26 bg-white rounded-2xl border border-slate-200" />
          <div className="h-26 bg-white rounded-2xl border border-slate-200" />
          <div className="h-26 bg-white rounded-2xl border border-slate-200" />
          <div className="h-26 bg-white rounded-2xl border border-slate-200" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 h-72 bg-white rounded-2xl border border-slate-200" />
          <div className="h-72 bg-white rounded-2xl border border-slate-200" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3 max-w-lg mx-auto mt-8">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Dashboard Data Unavailable</h2>
        <p className="text-xs text-slate-500">{error}</p>
        <button
          type="button"
          onClick={() => loadDashboard()}
          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const {
    overview,
    sales,
    finances,
    bestSellers,
    monthlyTrend,
    recentSales,
    recentPurchases,
    recentMovements,
  } = data || {};

  return (
    <div className="space-y-4">
      {/* Clean Responsive Hero Banner — action buttons stay aligned without wrapping awkwardly */}
      <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase font-mono bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center space-x-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>ENTERPRISE HUB</span>
            </span>
            <span className="flex items-center space-x-1.5 text-xs text-slate-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Boutique Inventory Live</span>
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-slate-900 truncate">
            Welcome back, <span>{user?.name || 'Team Member'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized inventory balances, fast retail billing, and real-time financial tracking.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {can('sales:create') && (
            <button
              type="button"
              onClick={() => navigate('/billing')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <Receipt className="w-3.5 h-3.5 text-white" />
              <span>Quick Billing</span>
            </button>
          )}
          {can('purchases:create') && (
            <button
              type="button"
              onClick={() => navigate('/purchases')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-slate-600" />
              <span>New Purchase Order</span>
            </button>
          )}
          {can('products:create') && (
            <button
              type="button"
              onClick={() => navigate('/products')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs cursor-pointer transition-colors whitespace-nowrap"
            >
              <PerfumeBottle className="w-3.5 h-3.5 text-slate-600" />
              <span>Add Fragrance</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500">Today&apos;s Sales Revenue</span>
            <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-display font-extrabold text-slate-900 tracking-tight">
            ₹{(sales?.todayRevenue || 0).toLocaleString('en-IN')}
          </p>
          <div className="flex items-center space-x-2 mt-1.5">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              +{sales?.todayOrders || 0} Orders
            </span>
            <span className="text-[11px] text-slate-500">settled today</span>
          </div>
        </div>

        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500">Month-to-Date Revenue</span>
            <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-display font-extrabold text-slate-900 tracking-tight">
            ₹{(sales?.monthRevenue || 0).toLocaleString('en-IN')}
          </p>
          <div className="flex items-center space-x-2 mt-1.5">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              ₹{(sales?.monthGrossProfit || 0).toLocaleString('en-IN')} Margin
            </span>
          </div>
        </div>

        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500">Inventory Vault Qty</span>
            <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-display font-extrabold text-slate-900 tracking-tight">
            {overview?.totalStockQty || 0} <span className="text-xs font-normal text-slate-500">units</span>
          </p>
          <div className="flex items-center space-x-2 mt-1.5">
            <span className="text-[11px] text-slate-500">
              Retail Potential:{' '}
              <strong className="text-slate-800">₹{(overview?.valuationRetail || 0).toLocaleString('en-IN')}</strong>
            </span>
          </div>
        </div>

        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500">Stock Health Monitor</span>
            <div className="p-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center space-x-4 mt-1">
            <div>
              <p className="text-2xl font-display font-extrabold text-slate-800">{overview?.lowStockCount || 0}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider font-mono">Low Stock</p>
            </div>
            <div className="h-8 border-l border-slate-200" />
            <div>
              <p className="text-2xl font-display font-extrabold text-slate-700">{overview?.outOfStockCount || 0}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider font-mono">Depleted</p>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Fast Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Fragrance Formulas</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">
              {overview?.totalProducts || 0}{' '}
              <span className="text-xs text-slate-500">({overview?.totalVariants || 0} SKUs)</span>
            </p>
          </div>
          <PerfumeBottle className="w-5 h-5 text-blue-600" />
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Perfume Brands</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">{overview?.totalBrands || 0} Active Houses</p>
          </div>
          <Layers className="w-5 h-5 text-indigo-600" />
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Customer Receivables (AR)</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">
              ₹{(finances?.receivables || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <Users className="w-5 h-5 text-blue-600" />
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Supplier Payables (AP)</p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">
              ₹{(finances?.payables || 0).toLocaleString('en-IN')}
            </p>
          </div>
          <Truck className="w-5 h-5 text-slate-700" />
        </div>
      </div>

      {/* Chart & Best Sellers Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 luxury-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900">Revenue & Margin Performance</h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">6-Month sales trajectory and gross margin curves</p>
            </div>
            <div className="flex items-center space-x-3 text-xs">
              <span className="flex items-center space-x-1.5 text-blue-600 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                <span>Revenue</span>
              </span>
              <span className="flex items-center space-x-1.5 text-emerald-600 font-semibold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                <span>Gross Profit</span>
              </span>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrend || []} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGradBlue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="profitGradEmerald" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v / 1000}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                    color: '#0F172A',
                  }}
                  formatter={(val, name) => [`₹${Number(val || 0).toLocaleString('en-IN')}`, name]}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Sales Revenue"
                  stroke="#2563EB"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#salesGradBlue)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  name="Gross Profit"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#profitGradEmerald)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Best-Selling Perfumes */}
        <div className="luxury-card p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900">Top Moving Fragrances</h2>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                MONTHLY
              </span>
            </div>

            <div className="space-y-2">
              {bestSellers && bestSellers.length > 0 ? (
                bestSellers.map((item, idx) => (
                  <div
                    key={item._id || idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black font-mono shrink-0 ${
                          idx === 0
                            ? 'bg-blue-600 text-white'
                            : idx === 1
                            ? 'bg-slate-700 text-white'
                            : 'bg-slate-500 text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono truncate">{item.sku}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-slate-900">{item.quantitySold} bottles</p>
                      <p className="text-[10px] text-blue-600 font-semibold">
                        ₹{(item.revenue || 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-10 text-xs text-slate-500">No sales recorded yet this month</div>
              )}
            </div>
          </div>

          {can('reports:view') && (
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="w-full mt-3 py-2 rounded-xl text-xs font-bold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer text-center"
            >
              Access Full Sales Report &rarr;
            </button>
          )}
        </div>
      </div>

      {/* Real-time Activity Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Recent POS Sales */}
        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-200">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono flex items-center space-x-1.5">
              <Receipt className="w-3.5 h-3.5 text-blue-600" />
              <span>Recent Sales Receipts</span>
            </h3>
            {can('sales:view') && (
              <button
                type="button"
                onClick={() => navigate('/sales')}
                className="text-[10px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                View All
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {recentSales && recentSales.length > 0 ? (
              recentSales.map((s) => (
                <div key={s._id} className="py-2 flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 font-mono truncate">{s.invoiceNo}</p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {s.customerName || 'Walk-in Guest'} &bull;{' '}
                      {s.saleDate ? new Date(s.saleDate).toLocaleDateString() : '—'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-900">₹{(s.grandTotal || 0).toLocaleString('en-IN')}</p>
                    <span
                      className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-bold ${
                        s.paymentStatus === 'paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {s.paymentStatus}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">No recent sales recorded</p>
            )}
          </div>
        </div>

        {/* Recent Purchases (PO) */}
        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-200">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono flex items-center space-x-1.5">
              <ShoppingCart className="w-3.5 h-3.5 text-slate-700" />
              <span>Restock Orders (PO)</span>
            </h3>
            {can('purchases:view') && (
              <button
                type="button"
                onClick={() => navigate('/purchases')}
                className="text-[10px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                View All
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {recentPurchases && recentPurchases.length > 0 ? (
              recentPurchases.map((p) => (
                <div key={p._id} className="py-2 flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 font-mono truncate">{p.number}</p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {p.supplier?.name || 'Supplier'} &bull;{' '}
                      {p.orderDate ? new Date(p.orderDate).toLocaleDateString() : '—'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-slate-900">₹{(p.grandTotal || 0).toLocaleString('en-IN')}</p>
                    <span
                      className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-bold ${
                        p.status === 'received'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">No purchase orders yet</p>
            )}
          </div>
        </div>

        {/* Recent Stock Movements */}
        <div className="luxury-card p-4">
          <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-200">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono flex items-center space-x-1.5">
              <Activity className="w-3.5 h-3.5 text-slate-700" />
              <span>Ledger Movement Stream</span>
            </h3>
            {can('inventory:view') && (
              <button
                type="button"
                onClick={() => navigate('/inventory')}
                className="text-[10px] font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                View Ledger
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {recentMovements && recentMovements.length > 0 ? (
              recentMovements.map((m) => (
                <div key={m._id} className="py-2 flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{m.product?.name || 'Fragrance Bottle'}</p>
                    <p className="text-[10px] text-slate-500 font-mono truncate">
                      {m.variant?.sku} &bull; {m.type}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-bold font-mono ${m.quantity > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </p>
                    <p className="text-[10px] text-slate-500">Bal: {m.balanceAfter ?? 0}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">No stock movements recorded</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
