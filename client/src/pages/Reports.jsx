import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  TrendingUp,
  Download,
  Calendar,
  Boxes,
  PieChart,
  Receipt,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';

export default function Reports() {
  const { can } = useAuth();
  const [activeTab, setActiveTab] = useState(() => (can('financials:view') ? 'pl' : 'sales'));
  const [plData, setPlData] = useState(null);
  const [valuationData, setValuationData] = useState(null);
  const [salesReport, setSalesReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [dateFilter, setDateFilter] = useState({
    from: '',
    to: '',
  });

  const loadReports = useCallback(() => {
    setLoading(true);
    setError('');
    const params = {};
    if (dateFilter.from) params.from = dateFilter.from;
    if (dateFilter.to) params.to = dateFilter.to;

    Promise.allSettled([
      can('financials:view') ? api.get('/reports/profit-loss', { params }) : Promise.resolve(null),
      can('inventory:view') || can('reports:view') ? api.get('/reports/inventory-valuation') : Promise.resolve(null),
      api.get('/reports/sales', { params }),
    ])
      .then(([plRes, valRes, saleRes]) => {
        let anySucceeded = false;

        if (plRes.status === 'fulfilled' && plRes.value) {
          setPlData(plRes.value.data.data);
          anySucceeded = true;
        }
        if (valRes.status === 'fulfilled' && valRes.value) {
          setValuationData(valRes.value.data.data);
          anySucceeded = true;
        }
        if (saleRes.status === 'fulfilled' && saleRes.value) {
          setSalesReport(saleRes.value.data.data);
          anySucceeded = true;
        }

        if (!anySucceeded) {
          const msg =
            saleRes.reason?.response?.data?.error?.message ||
            plRes.reason?.response?.data?.error?.message ||
            'Failed to load report data from database.';
          setError(msg);
        }
      })
      .finally(() => setLoading(false));
  }, [dateFilter, can]);

  useEffect(() => {
    let active = true;
    const params = {};
    if (dateFilter.from) params.from = dateFilter.from;
    if (dateFilter.to) params.to = dateFilter.to;

    Promise.allSettled([
      can('financials:view') ? api.get('/reports/profit-loss', { params }) : Promise.resolve(null),
      can('inventory:view') || can('reports:view') ? api.get('/reports/inventory-valuation') : Promise.resolve(null),
      api.get('/reports/sales', { params }),
    ])
      .then(([plRes, valRes, saleRes]) => {
        if (!active) return;
        let anySucceeded = false;

        if (plRes.status === 'fulfilled' && plRes.value) {
          setPlData(plRes.value.data.data);
          anySucceeded = true;
        }
        if (valRes.status === 'fulfilled' && valRes.value) {
          setValuationData(valRes.value.data.data);
          anySucceeded = true;
        }
        if (saleRes.status === 'fulfilled' && saleRes.value) {
          setSalesReport(saleRes.value.data.data);
          anySucceeded = true;
        }

        if (!anySucceeded) {
          const msg =
            saleRes.reason?.response?.data?.error?.message ||
            plRes.reason?.response?.data?.error?.message ||
            'Failed to load report data from database.';
          setError(msg);
        } else {
          setError('');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dateFilter, can]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = {};
      if (dateFilter.from) params.from = dateFilter.from;
      if (dateFilter.to) params.to = dateFilter.to;

      const res = await api.get('/reports/export/sales-csv', {
        params,
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `sales_report_${dateFilter.from || 'all'}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Sales CSV report exported');
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to export sales CSV');
    } finally {
      setExporting(false);
    }
  };

  const formatCurrency = (val) => {
    if (val == null) return '₹0';
    const num = Number(val);
    if (num < 0) {
      return `-₹${Math.abs(num).toLocaleString('en-IN')}`;
    }
    return `₹${num.toLocaleString('en-IN')}`;
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A]">
            Financial Reports &amp; Inventory Valuation
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Certified accounting summaries: Profit &amp; Loss, Sales Analytics, Stock Valuation, and CSV exports.
          </p>
        </div>

        {can('reports:export') && (
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] shadow-xs transition-colors cursor-pointer self-start sm:self-auto disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-blue-600" />
            <span>{exporting ? 'Exporting...' : 'Export Sales CSV'}</span>
          </button>
        )}
      </div>

      {/* Tabs & Date Range Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {can('financials:view') && (
            <button
              type="button"
              onClick={() => setActiveTab('pl')}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer ${activeTab === 'pl'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Profit &amp; Loss Statement</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer ${activeTab === 'sales'
              ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Sales Analytics</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('valuation')}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer ${activeTab === 'valuation'
              ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Inventory Valuation</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#334155] font-semibold flex items-center space-x-1">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>Filter:</span>
          </span>
          <label htmlFor="reports-date-from" className="sr-only">Date from</label>
          <input
            id="reports-date-from"
            name="dateFrom"
            type="date"
            autoComplete="off"
            value={dateFilter.from}
            onChange={(e) => {
              setLoading(true);
              setDateFilter({ ...dateFilter, from: e.target.value });
            }}
            className="px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-blue-600"
          />
          <span className="text-[#94A3B8] text-[11px]">to</span>
          <label htmlFor="reports-date-to" className="sr-only">Date to</label>
          <input
            id="reports-date-to"
            name="dateTo"
            type="date"
            autoComplete="off"
            value={dateFilter.to}
            onChange={(e) => {
              setLoading(true);
              setDateFilter({ ...dateFilter, to: e.target.value });
            }}
            className="px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-blue-600"
          />
          {(dateFilter.from || dateFilter.to) && (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setDateFilter({ from: '', to: '' });
              }}
              className="text-[11px] text-blue-600 font-semibold hover:underline cursor-pointer ml-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-12 text-center text-xs text-[#94A3B8]">
          <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          Calculating statement metrics...
        </div>
      ) : error && !plData && !valuationData && !salesReport ? (
        <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900">Unable to Load Financial Reports</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={loadReports}
            className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : activeTab === 'pl' && plData ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Sales Revenue</span>
                <p className="text-2xl font-bold text-[#0F172A] mt-1">{formatCurrency(plData.revenue)}</p>
              </div>
              <p className="text-[10px] text-[#94A3B8] mt-2 pt-2 border-t border-[#F1F5F9]">Net invoiced customer sales</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Cost of Goods Sold (COGS)</span>
                <p className="text-2xl font-bold text-[#475569] mt-1">{formatCurrency(plData.cogs)}</p>
              </div>
              <p className="text-[10px] text-[#94A3B8] mt-2 pt-2 border-t border-[#F1F5F9]">Stock cost of perfumes sold</p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Gross Profit</span>
                <p className="text-2xl font-bold text-emerald-700 mt-1">{formatCurrency(plData.grossProfit)}</p>
              </div>
              <p className="text-[10px] text-emerald-700 font-semibold mt-2 pt-2 border-t border-[#F1F5F9]">
                {plData.grossMarginPercent ?? 0}% gross margin
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Net Operating Profit</span>
                <p className={`text-2xl font-bold mt-1 ${plData.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {formatCurrency(plData.netProfit)}
                </p>
              </div>
              <p className="text-[10px] text-[#94A3B8] mt-2 pt-2 border-t border-[#F1F5F9]">After operating disbursements</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between space-y-3.5 text-xs h-full">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
                <h3 className="font-bold text-[#0F172A] uppercase tracking-wider text-xs flex items-center space-x-2">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  <span>Comprehensive Income Statement</span>
                </h3>
                <span className="text-[10px] text-[#64748B] bg-[#F1F5F9] px-2.5 py-0.5 rounded-full border border-[#E2E8F0]">
                  Accrual Basis
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between py-1 text-[#0F172A] font-semibold">
                  <span>Gross Sales Revenue</span>
                  <span className="font-mono text-sm">{formatCurrency(plData.revenue)}</span>
                </div>

                <div className="flex items-center justify-between py-1 text-rose-600 font-medium">
                  <span>Less: Cost of Goods Sold (COGS)</span>
                  <span className="font-mono text-sm">-{formatCurrency(plData.cogs)}</span>
                </div>

                <div className="flex items-center justify-between py-2.5 px-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] font-bold text-emerald-700 text-sm">
                  <span>GROSS PROFIT</span>
                  <span className="font-mono text-base">{formatCurrency(plData.grossProfit)}</span>
                </div>

                <div className="pt-2">
                  <span className="text-[#334155] font-bold uppercase tracking-wider text-[11px] block mb-1.5">
                    Operating Expenses
                  </span>

                  <div className="space-y-1 pl-2">
                    {plData.expensesByCategory && plData.expensesByCategory.length > 0 ? (
                      plData.expensesByCategory.map((e) => (
                        <div key={e.category} className="flex items-center justify-between py-1 text-[#64748B] hover:text-[#0F172A]">
                          <span className="capitalize flex items-center space-x-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#CBD5E1]" />
                            <span>{e.category}</span>
                          </span>
                          <span className="font-mono">{formatCurrency(e.amount)}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-[11px] text-[#94A3B8] italic py-1">No operating expenses recorded for period.</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-t border-[#E2E8F0] text-rose-600 font-semibold">
                  <span>Total Operating Expenses</span>
                  <span className="font-mono text-sm">-{formatCurrency(plData.totalOperatingExpenses)}</span>
                </div>

                <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-blue-50 border border-blue-200 font-bold text-base text-blue-900">
                  <span>NET PROFIT / (LOSS)</span>
                  <span className="font-mono text-lg">{formatCurrency(plData.netProfit)}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 p-4 sm:p-5 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex flex-col justify-between space-y-3.5 text-xs h-full">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
                <h3 className="font-bold text-[#0F172A] uppercase tracking-wider text-xs flex items-center space-x-2">
                  <PieChart className="w-4 h-4 text-blue-600" />
                  <span>Expense Distribution &amp; Health</span>
                </h3>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Gross Margin</span>
                    <span className="font-bold text-emerald-700">{plData.grossMarginPercent ?? 0}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(Math.max(plData.grossMarginPercent || 0, 0), 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Operating Expense Ratio</span>
                    <span className="font-bold text-[#0F172A]">
                      {plData.revenue > 0
                        ? `${Math.round(((plData.totalOperatingExpenses || 0) / plData.revenue) * 100)}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          Math.max(
                            plData.revenue > 0
                              ? Math.round(((plData.totalOperatingExpenses || 0) / plData.revenue) * 100)
                              : 0,
                            0
                          ),
                          100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                  <span className="text-[#334155] font-bold text-[11px] uppercase tracking-wider block">
                    Category Breakdown
                  </span>
                  <div className="space-y-2">
                    {plData.expensesByCategory && plData.expensesByCategory.length > 0 ? (
                      plData.expensesByCategory.map((e) => {
                        const pct =
                          plData.totalOperatingExpenses > 0
                            ? Math.round((e.amount / plData.totalOperatingExpenses) * 100)
                            : 0;
                        return (
                          <div key={e.category} className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="capitalize text-[#334155] font-medium">{e.category}</span>
                              <span className="text-[#64748B] font-mono">
                                {formatCurrency(e.amount)} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                              <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-[11px] text-[#94A3B8] italic">No operating expense categories recorded.</p>
                    )}
                  </div>
                </div>

                <div className="bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                  <p className="text-[11px] font-semibold text-[#0F172A]">Operating Performance Summary</p>
                  <p className="text-[10px] text-[#64748B] mt-0.5">
                    {plData.netProfit >= 0
                      ? 'The business is operating profitably with healthy gross margins.'
                      : 'Operating disbursements exceed gross profit for the period. Review overhead costs.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'sales' && salesReport ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Invoices Count</span>
              <p className="text-2xl font-bold text-[#0F172A] mt-1">{salesReport.totals?.count || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Total Net Sales</span>
              <p className="text-2xl font-bold text-blue-600 mt-1">{formatCurrency(salesReport.totals?.totalSales)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Collected Amount</span>
              <p className="text-2xl font-bold text-emerald-700 mt-1">{formatCurrency(salesReport.totals?.totalPaid)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Outstanding Balance</span>
              <p className="text-2xl font-bold text-rose-600 mt-1">{formatCurrency(salesReport.totals?.totalBalance)}</p>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table aria-label="Sales Analytics Table" className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Invoice</th>
                    <th scope="col" className="px-4 py-3">Date</th>
                    <th scope="col" className="px-4 py-3">Customer</th>
                    <th scope="col" className="px-4 py-3 text-right">Tax</th>
                    <th scope="col" className="px-4 py-3 text-right">Grand Total</th>
                    <th scope="col" className="px-4 py-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {!salesReport.sales || salesReport.sales.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-12 text-center text-[#94A3B8]">
                        No sales recorded for the selected date range.
                      </td>
                    </tr>
                  ) : (
                    salesReport.sales.map((s) => (
                      <tr key={s._id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">{s.invoiceNo}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.saleDate ? new Date(s.saleDate).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">{s.customerName || 'Walk-in'}</td>
                        <td className="px-4 py-3 text-right text-slate-600">{formatCurrency(s.taxTotal)}</td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">{formatCurrency(s.grandTotal)}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${s.paymentStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : s.paymentStatus === 'partial'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-700'
                              }`}
                          >
                            {s.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'valuation' && valuationData ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Total Physical Stock</span>
              <p className="text-2xl font-bold text-[#0F172A] mt-1">
                {valuationData.summary?.totalQty ?? 0} <span className="text-xs text-[#64748B] font-normal">units</span>
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Cost Valuation (Purchase)</span>
              <p className="text-2xl font-bold text-[#334155] mt-1">
                {formatCurrency(valuationData.summary?.totalCostValuation)}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Retail Valuation (Potential Sales)</span>
              <p className="text-2xl font-bold text-blue-600 mt-1">
                {formatCurrency(valuationData.summary?.totalRetailValuation)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table aria-label="Perfume Inventory Valuation Table" className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                  <tr>
                    <th scope="col" className="px-4 py-3">Perfume Product</th>
                    <th scope="col" className="px-4 py-3">SKU &amp; Spec</th>
                    <th scope="col" className="px-4 py-3 text-right">Units</th>
                    <th scope="col" className="px-4 py-3 text-right">Unit Cost</th>
                    <th scope="col" className="px-4 py-3 text-right">Total Cost Value</th>
                    <th scope="col" className="px-4 py-3 text-right">Potential Gross Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {!valuationData.items || valuationData.items.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-12 text-center text-[#94A3B8]">
                        No active inventory variants found for valuation.
                      </td>
                    </tr>
                  ) : (
                    valuationData.items.map((item) => (
                      <tr key={item.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-4 py-3 font-bold text-[#0F172A]">
                          {item.name}
                          <span className="block text-[10px] text-blue-600 font-semibold">{item.brand}</span>
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">
                          {item.sku} ({item.sizeMl}ml {item.concentration})
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#0F172A]">{item.stock}</td>
                        <td className="px-4 py-3 text-right text-[#64748B]">{formatCurrency(item.unitCost)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-[#0F172A]">
                          {formatCurrency(item.totalCostValue)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatCurrency(item.potentialProfit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
          <BarChart3 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">No Report Data Available</p>
          <p className="text-xs text-slate-500">Select another tab or adjust your date filter.</p>
        </div>
      )}
    </div>
  );
}
