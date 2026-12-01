import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  X,
  FileText,
  Download,
  Trash2,
  Search,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import { generatePaymentVoucherPdf } from '../utils/pdfGenerator';
import PaymentVoucherModal from '../components/PaymentVoucherModal';
import ConfirmModal from '../components/ConfirmModal';
import { TableMetaRow, TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

export default function Payments() {
  const { can } = useAuth();
  const [payments, setPayments] = useState([]);
  const [cashPreview, setCashPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showCustomerPayModal, setShowCustomerPayModal] = useState(false);
  const [showSupplierPayModal, setShowSupplierPayModal] = useState(false);
  const [showClosingModal, setShowClosingModal] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  const [payForm, setPayForm] = useState({ entityId: '', amount: '', method: 'cash', reference: '', notes: '' });
  const [countedCash, setCountedCash] = useState('');

  // Clean Filters & Pagination
  const [directionFilter, setDirectionFilter] = useState('all');
  const [paySearch, setPaySearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [payRowsPerPage, setPayRowsPerPage] = useState(10);
  const [payPage, setPayPage] = useState(1);

  const applySettledResults = useCallback((pRes, cRes, custRes, supRes) => {
    if (pRes.status === 'fulfilled') {
      setPayments(pRes.value.data.data.items || []);
      setError(null);
    } else if (pRes.reason?.name !== 'CanceledError' && pRes.reason?.code !== 'ERR_CANCELED') {
      const msg = pRes.reason?.response?.data?.error?.message || 'Failed to load financial records';
      setError(msg);
      toast.error(msg);
    }
    if (cRes.status === 'fulfilled') {
      setCashPreview(cRes.value.data.data);
    }
    if (custRes.status === 'fulfilled' && custRes.value) {
      setCustomers(custRes.value.data.data.items || []);
    }
    if (supRes.status === 'fulfilled' && supRes.value) {
      setSuppliers(supRes.value.data.data.items || []);
    }
  }, []);

  const reloadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [pRes, cRes, custRes, supRes] = await Promise.allSettled([
      api.get('/payments?limit=200'),
      api.get('/payments/cash-preview'),
      can('customers:view') ? api.get('/customers?limit=100') : Promise.resolve(null),
      can('suppliers:view') ? api.get('/suppliers?limit=100') : Promise.resolve(null),
    ]);
    applySettledResults(pRes, cRes, custRes, supRes);
    setLoading(false);
  }, [applySettledResults, can]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchAll() {
      const [pRes, cRes, custRes, supRes] = await Promise.allSettled([
        api.get('/payments?limit=200', { signal: controller.signal }),
        api.get('/payments/cash-preview', { signal: controller.signal }),
        can('customers:view') ? api.get('/customers?limit=100', { signal: controller.signal }) : Promise.resolve(null),
        can('suppliers:view') ? api.get('/suppliers?limit=100', { signal: controller.signal }) : Promise.resolve(null),
      ]);
      if (!active) return;
      applySettledResults(pRes, cRes, custRes, supRes);
      setLoading(false);
    }

    fetchAll();
    return () => {
      active = false;
      controller.abort();
    };
  }, [applySettledResults, can]);

  const openCustomerPayModal = () => {
    setPayForm({ entityId: '', amount: '', method: 'cash', reference: '', notes: '' });
    setShowCustomerPayModal(true);
  };

  const openSupplierPayModal = () => {
    setPayForm({ entityId: '', amount: '', method: 'bank', reference: '', notes: '' });
    setShowSupplierPayModal(true);
  };

  const handleCustomerPayment = async (e) => {
    e.preventDefault();
    const amount = Number(payForm.amount);
    if (!payForm.entityId) {
      toast.error('Please select a customer.');
      return;
    }
    if (!payForm.amount || !Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter an amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/payments/customer', {
        customerId: payForm.entityId,
        amount,
        method: payForm.method,
        reference: payForm.reference.trim(),
        notes: payForm.notes.trim(),
      });
      setShowCustomerPayModal(false);
      toast.success('Customer receipt recorded');
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Payment recording failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSupplierPayment = async (e) => {
    e.preventDefault();
    const amount = Number(payForm.amount);
    if (!payForm.entityId) {
      toast.error('Please select a supplier.');
      return;
    }
    if (!payForm.amount || !Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter an amount greater than zero.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/payments/supplier', {
        supplierId: payForm.entityId,
        amount,
        method: payForm.method,
        reference: payForm.reference.trim(),
        notes: payForm.notes.trim(),
      });
      setShowSupplierPayModal(false);
      toast.success('Supplier payout recorded');
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Payment recording failed');
    } finally {
      setSaving(false);
    }
  };

  const handleClosingSubmit = async (e) => {
    e.preventDefault();
    if (!cashPreview?.branchId) {
      toast.error('Branch register could not be resolved. Reload the page and retry.');
      return;
    }
    const counted = Number(countedCash);
    if (countedCash === '' || !Number.isFinite(counted) || counted < 0) {
      toast.error('Please enter a valid non-negative physical cash count.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/payments/cash-closings', {
        branchId: cashPreview.branchId,
        countedCash: counted,
        date: new Date(),
      });
      setShowClosingModal(false);
      setCountedCash('');
      toast.success('Daily cash register closing reconciled');
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to submit closing');
    } finally {
      setSaving(false);
    }
  };

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (directionFilter !== 'all' && p.direction !== directionFilter) return false;
      if (methodFilter && p.method !== methodFilter) return false;
      if (kindFilter && p.kind !== kindFilter) return false;
      if (paySearch.trim()) {
        const q = paySearch.trim().toLowerCase();
        return (
          (p.number || '').toLowerCase().includes(q) ||
          (p.customer?.name || p.supplier?.name || '').toLowerCase().includes(q) ||
          (p.method || '').toLowerCase().includes(q) ||
          (p.kind || '').toLowerCase().includes(q) ||
          (p.reference || '').toLowerCase().includes(q) ||
          (p.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [payments, directionFilter, methodFilter, kindFilter, paySearch]);

  const { totalPages: payTotalPages, safePage: paySafePage, pagedItems: pagedPayments } = useMemo(
    () => paginateList(filteredPayments, payPage, payRowsPerPage),
    [filteredPayments, payPage, payRowsPerPage]
  );

  const activeFiltersCount = [
    directionFilter !== 'all' ? directionFilter : '',
    paySearch.trim(),
    methodFilter,
    kindFilter,
  ].filter(Boolean).length;

  const resetFilters = () => {
    setDirectionFilter('all');
    setPaySearch('');
    setMethodFilter('');
    setKindFilter('');
    setPayPage(1);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/payments/${deleteTarget._id}`);
      toast.success(`Payment record ${deleteTarget.number} deleted`);
      setDeleteTarget(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete payment record');
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">
            Payments &amp; Accounts
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage incoming customer receipts, supplier payouts, and cash drawer reconciliations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('payments:create') && can('customers:view') && (
            <button
              type="button"
              onClick={openCustomerPayModal}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Receive (AR)</span>
            </button>
          )}

          {can('payments:create') && can('suppliers:view') && (
            <button
              type="button"
              onClick={openSupplierPayModal}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Pay Supplier</span>
            </button>
          )}

          {can('payments:create') && (
            <button
              type="button"
              onClick={() => setShowClosingModal(true)}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Daily Closing</span>
            </button>
          )}
        </div>
      </div>

      {/* Daily Cash Status Summary */}
      {cashPreview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Cash In Today</p>
            <p className="text-xl font-bold text-emerald-600 mt-0.5">₹{(cashPreview.cashIn || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Cash Out</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">₹{(cashPreview.cashOut || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Cash Expenses</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">₹{(cashPreview.expensesCash || 0).toLocaleString('en-IN')}</p>
          </div>
          <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Drawer Cash</p>
              <p className="text-xl font-extrabold text-slate-900 mt-0.5">₹{(cashPreview.expectedCash || 0).toLocaleString('en-IN')}</p>
            </div>
            {can('payments:create') && (
              <button
                type="button"
                onClick={() => setShowClosingModal(true)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors cursor-pointer shrink-0"
              >
                Reconcile
              </button>
            )}
          </div>
        </div>
      )}

      {/* Simple Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-2.5 text-xs">
          {[
            { key: 'all', label: 'All Transactions', count: payments.length },
            { key: 'in', label: 'Inflow (+)', count: payments.filter((p) => p.direction === 'in').length },
            { key: 'out', label: 'Outflow (-)', count: payments.filter((p) => p.direction === 'out').length },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => { setDirectionFilter(f.key); setPayPage(1); }}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-colors cursor-pointer flex items-center space-x-1.5 ${directionFilter === f.key
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
            >
              <span>{f.label}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${directionFilter === f.key ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
                }`}>
                {f.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="payments-search-input" className="sr-only">Search payments</label>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="payments-search-input"
              type="text"
              autoComplete="off"
              value={paySearch}
              onChange={(e) => { setPaySearch(e.target.value); setPayPage(1); }}
              placeholder="Search payment #, party name, reference, or note..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
            />
            {paySearch && (
              <button
                type="button"
                aria-label="Clear payment search"
                onClick={() => { setPaySearch(''); setPayPage(1); }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="w-full lg:w-44">
            <label htmlFor="payments-kind-filter" className="sr-only">Filter by type</label>
            <select
              id="payments-kind-filter"
              value={kindFilter}
              onChange={(e) => { setKindFilter(e.target.value); setPayPage(1); }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">All Types</option>
              <option value="sale_payment">Sale Payment</option>
              <option value="customer_receipt">Customer Receipt</option>
              <option value="supplier_payment">Supplier Payment</option>
              <option value="cash_refund">Cash Refund</option>
            </select>
          </div>

          <div className="w-full lg:w-40">
            <label htmlFor="payments-method-filter" className="sr-only">Filter by payment method</label>
            <select
              id="payments-method-filter"
              value={methodFilter}
              onChange={(e) => { setMethodFilter(e.target.value); setPayPage(1); }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">All Methods</option>
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="upi">UPI / GPay</option>
              <option value="bank">Bank Transfer</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
        </div>

        <TableMetaRow
          showingCount={pagedPayments.length}
          totalCount={filteredPayments.length}
          itemLabel="transactions"
          activeFiltersCount={activeFiltersCount}
          onResetFilters={resetFilters}
        />
      </div>

      {/* Simple Clean Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="Payments and Transactions Ledger Table" className="w-full text-left text-xs text-slate-700">
            <caption className="sr-only">Financial Payments and Receipts Ledger</caption>
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th scope="col" className="py-3.5 px-5">Payment # &amp; Date</th>
                <th scope="col" className="py-3.5 px-4">Type</th>
                <th scope="col" className="py-3.5 px-4">Party</th>
                <th scope="col" className="py-3.5 px-4">Method &amp; Ref</th>
                <th scope="col" className="py-3.5 px-4 text-right">Amount</th>
                <th scope="col" className="py-3.5 px-4 text-center">Status</th>
                <th scope="col" className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-12 text-slate-400">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading payments...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="text-center py-12 space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadData}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center">
                    <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-800">No Payment Transactions Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {activeFiltersCount > 0 ? 'Try clearing your active filters.' : 'Payments from billing, AR collections, and vendor settlements appear here.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedPayments.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <button
                        type="button"
                        onClick={() => setSelectedVoucher(p)}
                        className="font-bold text-blue-600 hover:underline font-mono text-left cursor-pointer"
                        title="View Payment Voucher"
                      >
                        {p.number}
                      </button>
                      <p className="text-[11px] text-slate-500 mt-0.5">{new Date(p.date).toLocaleDateString('en-IN')}</p>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${p.direction === 'in'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                        {p.kind?.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{p.customer?.name || p.supplier?.name || 'Walk-in Guest'}</p>
                      {p.notes && <p className="text-[11px] text-slate-500 truncate max-w-xs">{p.notes}</p>}
                    </td>

                    <td className="py-3.5 px-4 text-slate-700">
                      <span className="uppercase font-semibold text-slate-800">{p.method}</span>
                      {p.reference && <span className="text-[11px] text-slate-500 block font-mono">{p.reference}</span>}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-bold text-sm">
                      <span className={p.direction === 'in' ? 'text-emerald-700' : 'text-slate-900'}>
                        {p.direction === 'in' ? '+' : '-'}₹{(p.amount || 0).toLocaleString('en-IN')}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full border ${p.status === 'voided' || p.status === 'failed'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                        {p.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center space-x-1.5">
                        <button
                          type="button"
                          aria-label={`View payment voucher for ${p.number}`}
                          onClick={() => setSelectedVoucher(p)}
                          title="View Voucher"
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-600 border border-slate-200 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Download PDF voucher for ${p.number}`}
                          onClick={() => {
                            generatePaymentVoucherPdf(p);
                            toast.success(`Voucher ${p.number} downloaded`);
                          }}
                          title="Download PDF"
                          className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        {can('payments:delete') && (
                          <button
                            type="button"
                            aria-label={`Delete payment record ${p.number}`}
                            onClick={() => setDeleteTarget(p)}
                            title="Delete Payment"
                            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          safePage={paySafePage}
          totalPages={payTotalPages}
          totalItems={filteredPayments.length}
          rowsPerPage={payRowsPerPage}
          onPageChange={setPayPage}
          onRowsPerPageChange={(n) => { setPayRowsPerPage(n); setPayPage(1); }}
          selectId="payments-rows-per-page"
        />
      </div>

      {/* Payment Voucher Modal */}
      {selectedVoucher && (
        <PaymentVoucherModal payment={selectedVoucher} onClose={() => setSelectedVoucher(null)} />
      )}

      {/* Customer Payment Modal */}
      {showCustomerPayModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                <span>Receive Customer Payment</span>
              </h3>
              <button type="button" aria-label="Close customer payment modal" onClick={() => setShowCustomerPayModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCustomerPayment} noValidate className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="customer-pay-entity" className="block font-medium text-slate-700 mb-1">Customer *</label>
                <select
                  id="customer-pay-entity"
                  name="customerId"
                  required
                  value={payForm.entityId}
                  onChange={(e) => setPayForm({ ...payForm, entityId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">Select Customer</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} &ndash; Due: ₹{(c.outstandingBalance || 0).toLocaleString('en-IN')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="customer-pay-amount" className="block font-medium text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    id="customer-pay-amount"
                    name="amount"
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    autoComplete="off"
                    placeholder="0"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 placeholder-slate-400"
                  />
                </div>

                <div>
                  <label htmlFor="customer-pay-method" className="block font-medium text-slate-700 mb-1">Payment Method</label>
                  <select
                    id="customer-pay-method"
                    name="method"
                    value={payForm.method}
                    onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI / GPay</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="customer-pay-ref" className="block font-medium text-slate-700 mb-1">Reference No</label>
                <input
                  id="customer-pay-ref"
                  name="reference"
                  type="text"
                  autoComplete="off"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  placeholder="e.g. UPI-TXN-998822"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="customer-pay-notes" className="block font-medium text-slate-700 mb-1">Description / Notes</label>
                <input
                  id="customer-pay-notes"
                  name="notes"
                  type="text"
                  autoComplete="off"
                  value={payForm.notes}
                  onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                  placeholder="Optional payment remarks..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCustomerPayModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Payment Modal */}
      {showSupplierPayModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <ArrowUpRight className="w-4 h-4 text-slate-800" />
                <span>Pay Supplier Dues (AP)</span>
              </h3>
              <button type="button" aria-label="Close supplier payment modal" onClick={() => setShowSupplierPayModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSupplierPayment} noValidate className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="supplier-pay-entity" className="block font-medium text-slate-700 mb-1">Supplier *</label>
                <select
                  id="supplier-pay-entity"
                  name="supplierId"
                  required
                  value={payForm.entityId}
                  onChange={(e) => setPayForm({ ...payForm, entityId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">Select Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} &ndash; Due: ₹{(s.outstandingBalance || 0).toLocaleString('en-IN')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="supplier-pay-amount" className="block font-medium text-slate-700 mb-1">Amount (₹) *</label>
                  <input
                    id="supplier-pay-amount"
                    name="amount"
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    autoComplete="off"
                    placeholder="0"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 placeholder-slate-400"
                  />
                </div>

                <div>
                  <label htmlFor="supplier-pay-method" className="block font-medium text-slate-700 mb-1">Payment Method</label>
                  <select
                    id="supplier-pay-method"
                    name="method"
                    value={payForm.method}
                    onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="bank">Bank NEFT/RTGS</option>
                    <option value="cheque">Cheque</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="supplier-pay-ref" className="block font-medium text-slate-700 mb-1">Transaction Ref / Cheque No</label>
                <input
                  id="supplier-pay-ref"
                  name="reference"
                  type="text"
                  autoComplete="off"
                  value={payForm.reference}
                  onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                  placeholder="e.g. UTR-HDFC-001928"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="supplier-pay-notes" className="block font-medium text-slate-700 mb-1">Description / Notes</label>
                <input
                  id="supplier-pay-notes"
                  name="notes"
                  type="text"
                  autoComplete="off"
                  value={payForm.notes}
                  onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                  placeholder="Optional settlement remarks..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowSupplierPayModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {saving ? 'Recording...' : 'Record Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cash Closing Modal */}
      {showClosingModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                <span>End-of-Day Cash Reconciliation</span>
              </h3>
              <button type="button" aria-label="Close cash closing modal" onClick={() => setShowClosingModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleClosingSubmit} noValidate className="space-y-4 mt-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>System Expected Cash:</span>
                  <span className="font-bold text-slate-900">₹{(cashPreview?.expectedCash || 0).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div>
                <label htmlFor="closing-cash-count" className="block font-medium text-slate-700 mb-1">Physical Cash Count in Drawer (₹) *</label>
                <input
                  id="closing-cash-count"
                  name="countedCash"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  autoComplete="off"
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-none focus:border-blue-600"
                />
              </div>

              {countedCash !== '' && (
                <div className={`p-2.5 rounded-lg text-xs font-semibold ${Number(countedCash) === (cashPreview?.expectedCash || 0)
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border border-slate-300'
                  }`}>
                  Difference (Overage/Shortage): ₹{(Number(countedCash) - (cashPreview?.expectedCash || 0)).toFixed(2)}
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowClosingModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {saving ? 'Closing...' : 'Close Register'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Payment Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Payment Voucher?"
        subtitle="Linked invoice/bill settlements and party balances will be reversed."
        message={deleteTarget ? `${deleteTarget.number} — ₹${(deleteTarget.amount || 0).toLocaleString('en-IN')}` : ''}
        details={deleteTarget ? [
          `Party: ${deleteTarget.customer?.name || deleteTarget.supplier?.name || 'Walk-in'}`,
          `Method: ${deleteTarget.method?.toUpperCase()}`,
        ] : []}
        confirmLabel="Confirm Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
