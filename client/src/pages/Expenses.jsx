import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Calendar,
  Edit2,
  Trash2,
  X,
  Search,
  TrendingDown,
  Receipt,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TableMetaRow, TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

const CATEGORY_MAP = {
  packaging: { label: 'Packaging & Ribbons', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  rent: { label: 'Store Rent', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  salaries: { label: 'Salaries & Payroll', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  transport: { label: 'Shipping & Courier', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  electricity: { label: 'Electricity & Utilities', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  internet: { label: 'Internet & Comms', badge: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  marketing: { label: 'Fragrance Marketing', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  maintenance: { label: 'Showroom Maintenance', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  taxes: { label: 'Taxes & Govt Fees', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  other: { label: 'Other Operating', badge: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
};

function toLocalDateInput(value = new Date()) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function createInitialExpenseForm() {
  return {
    date: toLocalDateInput(),
    category: 'packaging',
    amount: '',
    paymentMethod: 'cash',
    reference: '',
    payee: '',
    description: '',
  };
}

export default function Expenses() {
  const { can } = useAuth();
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [showModal, setShowModal] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [form, setForm] = useState(createInitialExpenseForm);

  // Filter States
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Pagination
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Edit State
  const [editExpense, setEditExpense] = useState(null);
  const [editForm, setEditForm] = useState({
    date: '',
    category: 'packaging',
    amount: '',
    paymentMethod: 'cash',
    reference: '',
    payee: '',
    description: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  // Delete State
  const [deleteExpenseItem, setDeleteExpenseItem] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const buildExpensesUrl = useCallback(() => {
    const params = new URLSearchParams({ limit: '200' });
    if (selectedCategory) params.set('category', selectedCategory);
    if (selectedMethod) params.set('paymentMethod', selectedMethod);
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    return `/expenses?${params.toString()}`;
  }, [selectedCategory, selectedMethod, dateFrom, dateTo]);

  const reloadExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(buildExpensesUrl());
      setExpenses(res.data.data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load expenses';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [buildExpensesUrl]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchExpenses() {
      try {
        const res = await api.get(buildExpensesUrl(), { signal: controller.signal });
        if (active) {
          setExpenses(res.data.data.items || []);
          setError(null);
        }
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load expenses';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchExpenses();
    return () => {
      active = false;
      controller.abort();
    };
  }, [buildExpensesUrl]);

  // Client-side instant search filtering
  const filteredExpenses = useMemo(() => {
    if (!search.trim()) return expenses;
    const q = search.toLowerCase();
    return expenses.filter((e) =>
      (e.number && e.number.toLowerCase().includes(q)) ||
      (e.payee && e.payee.toLowerCase().includes(q)) ||
      (e.description && e.description.toLowerCase().includes(q)) ||
      (e.reference && e.reference.toLowerCase().includes(q))
    );
  }, [expenses, search]);

  const { totalPages, safePage, pagedItems: paginatedExpenses } = useMemo(
    () => paginateList(filteredExpenses, currentPage, rowsPerPage),
    [filteredExpenses, currentPage, rowsPerPage]
  );

  const activeFiltersCount = [
    search,
    selectedCategory,
    selectedMethod,
    dateFrom,
    dateTo,
  ].filter(Boolean).length;

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory('');
    setSelectedMethod('');
    setDateFrom('');
    setDateTo('');
    setCurrentPage(1);
  };

  const openCreateModal = () => {
    setForm(createInitialExpenseForm());
    setShowModal(true);
  };

  const closeCreateModal = () => {
    setShowModal(false);
    setForm(createInitialExpenseForm());
  };

  const openEditExpense = (exp) => {
    setEditExpense(exp);
    setEditForm({
      date: exp.date ? toLocalDateInput(exp.date) : toLocalDateInput(),
      category: exp.category || 'packaging',
      amount: exp.amount || '',
      paymentMethod: exp.paymentMethod || 'cash',
      reference: exp.reference || '',
      payee: exp.payee || '',
      description: exp.description || '',
    });
  };

  const handleUpdateExpense = async (e) => {
    e.preventDefault();
    if (!editExpense) return;
    const amount = Number(editForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Expense amount must be greater than zero.');
      return;
    }

    setEditSaving(true);
    try {
      await api.put(`/expenses/${editExpense._id}`, {
        category: editForm.category,
        amount,
        paymentMethod: editForm.paymentMethod,
        reference: editForm.reference.trim(),
        payee: editForm.payee.trim(),
        description: editForm.description.trim(),
        date: editForm.date || undefined,
      });
      toast.success(`Expense ${editExpense.number} updated`);
      setEditExpense(null);
      reloadExpenses();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update expense');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!deleteExpenseItem) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/expenses/${deleteExpenseItem._id}`);
      toast.success(`Expense ${deleteExpenseItem.number} deleted`);
      setDeleteExpenseItem(null);
      reloadExpenses();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete expense');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Expense amount must be greater than zero.');
      return;
    }

    setCreateSaving(true);
    try {
      await api.post('/expenses', {
        ...form,
        amount,
        reference: form.reference.trim(),
        payee: form.payee.trim(),
        description: form.description.trim(),
      });
      toast.success('Operating expense recorded');
      closeCreateModal();
      reloadExpenses();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to record expense');
    } finally {
      setCreateSaving(false);
    }
  };

  // Summary Metrics from filtered results
  const totalSpent = useMemo(() => filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0), [filteredExpenses]);
  const avgExpense = useMemo(
    () => (filteredExpenses.length > 0 ? Math.round(totalSpent / filteredExpenses.length) : 0),
    [filteredExpenses, totalSpent]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-[#0F172A]">
            Operating Expenses
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Track showroom rent, luxury packaging boxes, ribbons, utilities, payroll, and shipping disbursements.
          </p>
        </div>

        {can('expenses:create') && (
          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#0F172A] hover:bg-[#1E293B] text-white shadow-xs transition-colors cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Record Expense</span>
          </button>
        )}
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Total Disbursements</span>
            <p className="text-2xl font-bold text-[#0F172A] mt-1">₹{totalSpent.toLocaleString('en-IN')}</p>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">
              {activeFiltersCount > 0 ? 'Matching active filters' : 'Across all recorded operating bills'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#0F172A]">
            <Receipt className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Transactions Count</span>
            <p className="text-2xl font-bold text-[#0F172A] mt-1">{filteredExpenses.length}</p>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">Vouchers in current view</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#0F172A]">
            <Calendar className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-[#64748B] font-medium uppercase tracking-wider">Average Bill</span>
            <p className="text-2xl font-bold text-[#0F172A] mt-1">₹{avgExpense.toLocaleString('en-IN')}</p>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">Mean expenditure per voucher</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#0F172A]">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <label htmlFor="expense-search-input" className="sr-only">Search expenses</label>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
            <input
              id="expense-search-input"
              name="search"
              type="text"
              autoComplete="off"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by expense #, payee, description, or reference..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F172A] focus:ring-1 focus:ring-[#0F172A]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setCurrentPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="w-full lg:w-48">
            <label htmlFor="expense-filter-category" className="sr-only">Filter by category</label>
            <select
              id="expense-filter-category"
              name="category"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            >
              <option value="">All Categories</option>
              {Object.entries(CATEGORY_MAP).map(([key, info]) => (
                <option key={key} value={key}>{info.label}</option>
              ))}
            </select>
          </div>

          <div className="w-full lg:w-36">
            <label htmlFor="expense-filter-method" className="sr-only">Filter by payment method</label>
            <select
              id="expense-filter-method"
              name="paymentMethod"
              value={selectedMethod}
              onChange={(e) => {
                setSelectedMethod(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            >
              <option value="">All Methods</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank Transfer</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
            <label htmlFor="expense-date-from">From:</label>
            <input
              id="expense-date-from"
              name="dateFrom"
              type="date"
              autoComplete="off"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            />
            <label htmlFor="expense-date-to">To:</label>
            <input
              id="expense-date-to"
              name="dateTo"
              type="date"
              autoComplete="off"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
            />
          </div>
        </div>

        <TableMetaRow
          showingCount={paginatedExpenses.length}
          totalCount={filteredExpenses.length}
          itemLabel="expenses"
          activeFiltersCount={activeFiltersCount}
          onResetFilters={resetFilters}
        />
      </div>

      {/* Expenses Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table aria-label="Operating Expenses Ledger Table" className="w-full text-left text-xs">
            <caption className="sr-only">Operating Expenses Ledger</caption>
            <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
              <tr>
                <th scope="col" className="px-5 py-3.5">Expense # & Date</th>
                <th scope="col" className="px-4 py-3.5">Category</th>
                <th scope="col" className="px-4 py-3.5">Payee / Vendor</th>
                <th scope="col" className="px-4 py-3.5">Method & Ref</th>
                <th scope="col" className="px-4 py-3.5 text-right">Amount</th>
                <th scope="col" className="px-4 py-3.5">Description</th>
                <th scope="col" className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-16 text-[#94A3B8]">
                    <div className="w-6 h-6 border-2 border-[#0F172A] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading expenses ledger...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="text-center py-12 space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadExpenses}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0F172A] text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-16 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-[#64748B] mx-auto">
                        <Receipt className="w-6 h-6" />
                      </div>
                      <h4 className="font-bold text-[#0F172A] text-sm">No Operating Expenses Found</h4>
                      <p className="text-xs text-[#64748B]">
                        {activeFiltersCount > 0
                          ? 'No expense entries match your active search filters.'
                          : 'No expenses have been recorded yet.'}
                      </p>
                      {activeFiltersCount > 0 && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white border border-[#CBD5E1] text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedExpenses.map((exp) => {
                  const cat = CATEGORY_MAP[exp.category] || { label: exp.category, badge: 'bg-slate-100 text-slate-700 border-slate-200' };
                  return (
                    <tr key={exp._id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-5 py-4">
                        <p className="font-bold text-[#0F172A]">{exp.number}</p>
                        <p className="text-[10px] text-[#64748B]">{new Date(exp.date).toLocaleDateString()}</p>
                      </td>

                      <td className="px-4 py-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border capitalize ${cat.badge}`}>
                          {cat.label}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-[#0F172A] font-semibold">
                        {exp.payee || 'Direct Vendor'}
                      </td>

                      <td className="px-4 py-4 text-[#475569]">
                        <span className="uppercase font-semibold text-[#0F172A]">{exp.paymentMethod}</span>
                        {exp.reference && <span className="text-[10px] text-[#64748B] block font-mono">{exp.reference}</span>}
                      </td>

                      <td className="px-4 py-4 text-right font-bold text-rose-600 text-sm">
                        ₹{(exp.amount || 0).toLocaleString('en-IN')}
                      </td>

                      <td className="px-4 py-4 text-[#64748B] max-w-xs truncate">
                        {exp.description || 'N/A'}
                      </td>

                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          {can('expenses:edit') && (
                            <button
                              type="button"
                              aria-label={`Edit operating expense ${exp.number}`}
                              onClick={() => openEditExpense(exp)}
                              title="Edit Operating Expense"
                              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 transition-colors shadow-xs cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          {can('expenses:delete') && (
                            <button
                              type="button"
                              aria-label={`Delete operating expense ${exp.number}`}
                              onClick={() => setDeleteExpenseItem(exp)}
                              title="Delete Operating Expense"
                              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors shadow-xs cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          safePage={safePage}
          totalPages={totalPages}
          totalItems={filteredExpenses.length}
          rowsPerPage={rowsPerPage}
          onPageChange={setCurrentPage}
          onRowsPerPageChange={(n) => {
            setRowsPerPage(n);
            setCurrentPage(1);
          }}
          selectId="expense-rows-per-page"
        />
      </div>

      {/* Create Expense Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-base font-bold text-[#0F172A]">Record Business Expense</h3>
              <button
                type="button"
                aria-label="Close record expense modal"
                onClick={closeCreateModal}
                className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-add-date" className="block font-medium text-[#334155] mb-1">Date *</label>
                  <input
                    id="expense-add-date"
                    name="date"
                    type="date"
                    autoComplete="off"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  />
                </div>

                <div>
                  <label htmlFor="expense-add-category" className="block font-medium text-[#334155] mb-1">Category *</label>
                  <select
                    id="expense-add-category"
                    name="category"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  >
                    {Object.entries(CATEGORY_MAP).map(([key, info]) => (
                      <option key={key} value={key}>{info.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-add-amount" className="block font-medium text-[#334155] mb-1">Amount (₹) *</label>
                  <input
                    id="expense-add-amount"
                    name="amount"
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    autoComplete="off"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="e.g. 15000"
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] font-bold focus:outline-none focus:border-[#0F172A]"
                  />
                </div>

                <div>
                  <label htmlFor="expense-add-method" className="block font-medium text-[#334155] mb-1">Payment Method</label>
                  <select
                    id="expense-add-method"
                    name="paymentMethod"
                    value={form.paymentMethod}
                    onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-add-payee" className="block font-medium text-[#334155] mb-1">Payee / Recipient</label>
                  <input
                    id="expense-add-payee"
                    name="payee"
                    type="text"
                    autoComplete="name"
                    value={form.payee}
                    onChange={(e) => setForm({ ...form, payee: e.target.value })}
                    placeholder="e.g. Luxury Box Co."
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                  />
                </div>

                <div>
                  <label htmlFor="expense-add-ref" className="block font-medium text-[#334155] mb-1">Bill / Reference #</label>
                  <input
                    id="expense-add-ref"
                    name="reference"
                    type="text"
                    autoComplete="off"
                    value={form.reference}
                    onChange={(e) => setForm({ ...form, reference: e.target.value })}
                    placeholder="e.g. INV-BILL-402"
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:border-[#0F172A]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="expense-add-desc" className="block font-medium text-[#334155] mb-1">Description / Bill Notes</label>
                <textarea
                  id="expense-add-desc"
                  name="description"
                  rows="2"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Reason for expenditure..."
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {createSaving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Expense Modal */}
      {editExpense && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">Edit Expense</h3>
                <p className="text-[11px] text-[#64748B] font-mono">Voucher: {editExpense.number}</p>
              </div>
              <button
                type="button"
                aria-label="Close edit expense modal"
                onClick={() => setEditExpense(null)}
                className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateExpense} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-edit-date" className="block font-medium text-[#334155] mb-1">Date *</label>
                  <input
                    id="expense-edit-date"
                    name="date"
                    type="date"
                    autoComplete="off"
                    required
                    value={editForm.date}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="expense-edit-category" className="block font-medium text-[#334155] mb-1">Category *</label>
                  <select
                    id="expense-edit-category"
                    name="category"
                    value={editForm.category}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-blue-500"
                  >
                    {Object.entries(CATEGORY_MAP).map(([key, info]) => (
                      <option key={key} value={key}>{info.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-edit-amount" className="block font-medium text-[#334155] mb-1">Amount (₹) *</label>
                  <input
                    id="expense-edit-amount"
                    name="amount"
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    autoComplete="off"
                    value={editForm.amount}
                    onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] font-bold focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="expense-edit-method" className="block font-medium text-[#334155] mb-1">Payment Method</label>
                  <select
                    id="expense-edit-method"
                    name="paymentMethod"
                    value={editForm.paymentMethod}
                    onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-blue-500"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="expense-edit-payee" className="block font-medium text-[#334155] mb-1">Payee / Recipient</label>
                  <input
                    id="expense-edit-payee"
                    name="payee"
                    type="text"
                    autoComplete="name"
                    value={editForm.payee}
                    onChange={(e) => setEditForm({ ...editForm, payee: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label htmlFor="expense-edit-ref" className="block font-medium text-[#334155] mb-1">Bill / Reference #</label>
                  <input
                    id="expense-edit-ref"
                    name="reference"
                    type="text"
                    autoComplete="off"
                    value={editForm.reference}
                    onChange={(e) => setEditForm({ ...editForm, reference: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="expense-edit-desc" className="block font-medium text-[#334155] mb-1">Description</label>
                <textarea
                  id="expense-edit-desc"
                  name="description"
                  rows="2"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setEditExpense(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs transition-colors cursor-pointer"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Expense Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteExpenseItem)}
        title="Delete Operating Expense?"
        subtitle="Remove this disbursement voucher from the fiscal ledger."
        message={deleteExpenseItem ? `${deleteExpenseItem.number} — ₹${(deleteExpenseItem.amount || 0).toLocaleString('en-IN')}` : ''}
        details={deleteExpenseItem ? [
          `Category: ${CATEGORY_MAP[deleteExpenseItem.category]?.label || deleteExpenseItem.category}`,
          `Payee: ${deleteExpenseItem.payee || 'Direct Vendor'}`,
        ] : []}
        confirmLabel="Confirm Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteExpense}
        onCancel={() => setDeleteExpenseItem(null)}
      />
    </div>
  );
}
