import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  Plus,
  Award,
  Search,
  X,
  Edit2,
  Trash2,
  FileText,
  Receipt,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TableMetaRow, TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

const INITIAL_CUSTOMER_FORM = {
  name: '',
  phone: '',
  email: '',
  type: 'retail',
  discountPercent: 0,
  creditLimit: 0,
  notes: '',
};

export default function Customers() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Create Modal
  const [showModal, setShowModal] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [formData, setFormData] = useState(INITIAL_CUSTOMER_FORM);

  // Edit Modal
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editFormData, setEditFormData] = useState(INITIAL_CUSTOMER_FORM);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Ledger / Transaction History Modal
  const [ledgerCustomer, setLedgerCustomer] = useState(null);
  const [ledgerData, setLedgerData] = useState({ sales: [], payments: [] });
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // Row limit, filters & pagination
  const [tierFilter, setTierFilter] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('');
  const [custRowsPerPage, setCustRowsPerPage] = useState(10);
  const [custPage, setCustPage] = useState(1);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (tierFilter && c.type !== tierFilter) return false;
      if (balanceFilter === 'due' && !(Number(c.outstandingBalance || 0) > 0)) return false;
      if (balanceFilter === 'settled' && Number(c.outstandingBalance || 0) > 0) return false;
      return true;
    });
  }, [customers, tierFilter, balanceFilter]);

  const { totalPages: custTotalPages, safePage, pagedItems: pagedCust } = useMemo(
    () => paginateList(filteredCustomers, custPage, custRowsPerPage),
    [filteredCustomers, custPage, custRowsPerPage]
  );

  const activeFiltersCount = [search.trim(), tierFilter, balanceFilter].filter(Boolean).length;

  const resetFilters = () => {
    setSearch('');
    setTierFilter('');
    setBalanceFilter('');
    setCustPage(1);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const reloadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/customers?limit=100&search=${encodeURIComponent(debouncedSearch.trim())}`);
      setCustomers(res.data.data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load customer profiles';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchCustomers() {
      try {
        const res = await api.get(`/customers?limit=100&search=${encodeURIComponent(debouncedSearch.trim())}`, {
          signal: controller.signal,
        });
        if (active) {
          setCustomers(res.data.data.items || []);
          setError(null);
        }
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load customer profiles';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchCustomers();
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedSearch]);

  const closeCreateModal = () => {
    setShowModal(false);
    setFormData(INITIAL_CUSTOMER_FORM);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      toast.error('Customer name and phone number are required.');
      return;
    }
    const discount = Number(formData.discountPercent) || 0;
    if (discount < 0 || discount > 100) {
      toast.error('Default discount must be between 0% and 100%.');
      return;
    }
    const credit = Number(formData.creditLimit) || 0;
    if (credit < 0) {
      toast.error('Credit limit cannot be negative.');
      return;
    }

    setCreateSaving(true);
    try {
      await api.post('/customers', {
        ...formData,
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        discountPercent: discount,
        creditLimit: credit,
      });
      closeCreateModal();
      toast.success('Customer created');
      reloadCustomers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to create customer');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditModal = (c) => {
    setEditingCustomer(c);
    setEditFormData({
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      type: c.type || 'retail',
      discountPercent: c.discountPercent || 0,
      creditLimit: c.creditLimit || 0,
      notes: c.notes || '',
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingCustomer) return;
    if (!editFormData.name.trim() || !editFormData.phone.trim()) {
      toast.error('Customer name and phone number are required.');
      return;
    }
    const discount = Number(editFormData.discountPercent) || 0;
    if (discount < 0 || discount > 100) {
      toast.error('Discount must be between 0% and 100%.');
      return;
    }
    const credit = Number(editFormData.creditLimit) || 0;
    if (credit < 0) {
      toast.error('Credit limit cannot be negative.');
      return;
    }

    setEditSaving(true);
    try {
      await api.put(`/customers/${editingCustomer._id}`, {
        ...editFormData,
        name: editFormData.name.trim(),
        phone: editFormData.phone.trim(),
        email: editFormData.email.trim(),
        discountPercent: discount,
        creditLimit: credit,
      });
      setEditingCustomer(null);
      toast.success('Customer updated');
      reloadCustomers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update customer');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/customers/${deleteTarget._id}`);
      toast.success(`Customer ${deleteTarget.name} deleted`);
      setDeleteTarget(null);
      reloadCustomers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete customer');
    } finally {
      setDeleteLoading(false);
    }
  };

  const openLedger = async (c) => {
    setLedgerCustomer(c);
    setLedgerData({ sales: [], payments: [] });
    setLedgerLoading(true);
    try {
      const res = await api.get(`/customers/${c._id}/ledger`);
      setLedgerData(res.data.data || { sales: [], payments: [] });
    } catch {
      toast.error('Failed to load customer ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">
            Customers
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage customer accounts, VIP/wholesale tiers, loyalty points, and store credit.
          </p>
        </div>

        {can('customers:create') && (
          <button
            type="button"
            onClick={() => {
              closeCreateModal();
              setShowModal(true);
            }}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="customer-search-input" className="sr-only">
              Search by customer name, phone, or code
            </label>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="customer-search-input"
              name="search"
              type="text"
              autoComplete="off"
              aria-label="Search by customer name, phone, or code"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCustPage(1); }}
              placeholder="Search by customer name, phone, or code..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear customer search"
                onClick={() => { setSearch(''); setCustPage(1); }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="w-full lg:w-48">
            <label htmlFor="customer-tier-filter" className="sr-only">Filter by tier</label>
            <select
              id="customer-tier-filter"
              value={tierFilter}
              onChange={(e) => { setTierFilter(e.target.value); setCustPage(1); }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">All Customer Tiers</option>
              <option value="retail">Retail</option>
              <option value="vip">VIP Member</option>
              <option value="wholesale">Wholesale / Distributor</option>
            </select>
          </div>

          <div className="w-full lg:w-44">
            <label htmlFor="customer-balance-filter" className="sr-only">Filter by balance</label>
            <select
              id="customer-balance-filter"
              value={balanceFilter}
              onChange={(e) => { setBalanceFilter(e.target.value); setCustPage(1); }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">All Balances</option>
              <option value="due">With Balance Due (&gt; ₹0)</option>
              <option value="settled">Settled (₹0 Due)</option>
            </select>
          </div>
        </div>

        <TableMetaRow
          showingCount={pagedCust.length}
          totalCount={filteredCustomers.length}
          itemLabel="customers"
          activeFiltersCount={activeFiltersCount}
          onResetFilters={resetFilters}
        />
      </div>

      {/* Customer Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="Customers Table" className="w-full text-left text-xs text-slate-700">
            <caption className="sr-only">Customers Register</caption>
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th scope="col" className="py-3 px-4">Code</th>
                <th scope="col" className="py-3 px-4">Customer Name</th>
                <th scope="col" className="py-3 px-4">Contact (Phone / Email)</th>
                <th scope="col" className="py-3 px-4 text-center">Tier</th>
                <th scope="col" className="py-3 px-4 text-right">Loyalty Points</th>
                <th scope="col" className="py-3 px-4 text-right">Balance Due</th>
                <th scope="col" className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading customers...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadCustomers}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0F172A] text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No Customers Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {activeFiltersCount > 0 ? 'Try clearing your search or filters.' : 'Click "Add Customer" above to register a customer.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedCust.map((c) => (
                  <tr key={c._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-600">{c.code}</td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">{c.name}</td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 font-mono font-medium">{c.phone || '—'}</div>
                      {c.email && <div className="text-[11px] text-slate-500">{c.email}</div>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${c.type === 'vip'
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : c.type === 'wholesale'
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}>
                        {c.type === 'vip' ? 'VIP Perfume' : c.type === 'wholesale' ? 'Wholesale' : 'Boutique Retail'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-blue-600">
                      <span className="inline-flex items-center space-x-1">
                        <Award className="w-3.5 h-3.5" />
                        <span>{c.loyaltyPoints || 0} pts</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold">
                      <span className={c.outstandingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                        ₹{(c.outstandingBalance || 0).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        {can('sales:create') && (
                          <button
                            type="button"
                            aria-label={`Quick Bill for ${c.name}`}
                            onClick={() => navigate(`/billing?customerId=${c._id}`)}
                            title="Start Quick Bill for Customer"
                            className="inline-flex items-center space-x-1 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors cursor-pointer"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Quick Bill</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`View ledger for ${c.name}`}
                          onClick={() => openLedger(c)}
                          title="View Ledger & Purchase History"
                          className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        {can('customers:edit') && (
                          <button
                            type="button"
                            aria-label={`Edit customer ${c.name}`}
                            onClick={() => openEditModal(c)}
                            title="Edit Customer"
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {can('customers:delete') && (
                          <button
                            type="button"
                            aria-label={`Delete customer ${c.name}`}
                            onClick={() => setDeleteTarget(c)}
                            title="Delete Customer"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
          safePage={safePage}
          totalPages={custTotalPages}
          totalItems={filteredCustomers.length}
          rowsPerPage={custRowsPerPage}
          onPageChange={setCustPage}
          onRowsPerPageChange={(n) => { setCustRowsPerPage(n); setCustPage(1); }}
          selectId="customers-rows-per-page"
        />
      </div>

      {/* Add Customer Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Add Customer</h3>
              <button
                type="button"
                aria-label="Close add customer modal"
                onClick={closeCreateModal}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} noValidate className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="create-cust-name" className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  id="create-cust-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Tariq Al Mansoor"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="create-cust-phone" className="block font-medium text-slate-700 mb-1">Phone Number *</label>
                  <input
                    id="create-cust-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="create-cust-email" className="block font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    id="create-cust-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="e.g. tariq@domain.com"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="create-cust-type" className="block font-medium text-slate-700 mb-1">Customer Tier</label>
                  <select
                    id="create-cust-type"
                    name="type"
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="retail">Retail (Walk-in)</option>
                    <option value="vip">VIP Member</option>
                    <option value="wholesale">Wholesale / Distributor</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="create-cust-discount" className="block font-medium text-slate-700 mb-1">Default Discount (%)</label>
                  <input
                    id="create-cust-discount"
                    name="discountPercent"
                    type="number"
                    autoComplete="off"
                    min="0"
                    max="100"
                    placeholder="0"
                    value={formData.discountPercent}
                    onChange={(e) => setFormData({ ...formData, discountPercent: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="create-cust-credit" className="block font-medium text-slate-700 mb-1">Credit Limit (₹)</label>
                <input
                  id="create-cust-credit"
                  name="creditLimit"
                  type="number"
                  autoComplete="off"
                  min="0"
                  placeholder="0"
                  value={formData.creditLimit}
                  onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {createSaving ? 'Creating...' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Customer</h3>
                <p className="text-[11px] text-slate-500 font-mono">Code: {editingCustomer.code}</p>
              </div>
              <button
                type="button"
                aria-label="Close edit customer modal"
                onClick={() => setEditingCustomer(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdate} noValidate className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="edit-cust-name" className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  id="edit-cust-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  placeholder="Full name"
                  value={editFormData.name}
                  onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-cust-phone" className="block font-medium text-slate-700 mb-1">Phone Number *</label>
                  <input
                    id="edit-cust-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    placeholder="+91 98765 43210"
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-cust-email" className="block font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    id="edit-cust-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@domain.com"
                    value={editFormData.email}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-cust-type" className="block font-medium text-slate-700 mb-1">Customer Tier</label>
                  <select
                    id="edit-cust-type"
                    name="type"
                    value={editFormData.type}
                    onChange={(e) => setEditFormData({ ...editFormData, type: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="retail">Retail</option>
                    <option value="vip">VIP Member</option>
                    <option value="wholesale">Wholesale / Distributor</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-cust-discount" className="block font-medium text-slate-700 mb-1">Discount (%)</label>
                  <input
                    id="edit-cust-discount"
                    name="discountPercent"
                    type="number"
                    autoComplete="off"
                    min="0"
                    max="100"
                    placeholder="0"
                    value={editFormData.discountPercent}
                    onChange={(e) => setEditFormData({ ...editFormData, discountPercent: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-cust-credit" className="block font-medium text-slate-700 mb-1">Credit Limit (₹)</label>
                <input
                  id="edit-cust-credit"
                  name="creditLimit"
                  type="number"
                  autoComplete="off"
                  min="0"
                  placeholder="0"
                  value={editFormData.creditLimit}
                  onChange={(e) => setEditFormData({ ...editFormData, creditLimit: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {can('sales:create') ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/billing?customerId=${editingCustomer._id}`)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Open in Quick Bill</span>
                  </button>
                ) : <span />}

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setEditingCustomer(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                  >
                    {editSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Ledger & History Modal */}
      {ledgerCustomer && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Customer Ledger: {ledgerCustomer.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {ledgerCustomer.code} &bull; {ledgerCustomer.phone}
                </p>
              </div>
              <div className="flex items-center space-x-2">
                {can('sales:create') && (
                  <button
                    type="button"
                    onClick={() => navigate(`/billing?customerId=${ledgerCustomer._id}`)}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold flex items-center space-x-1.5 cursor-pointer transition-colors"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Quick Bill</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close customer ledger modal"
                  onClick={() => setLedgerCustomer(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Quick Stat Bar */}
            <div className="grid grid-cols-3 gap-3 my-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500">Loyalty Balance</span>
                <p className="text-base font-bold text-blue-600 mt-0.5">{ledgerCustomer.loyaltyPoints || 0} pts</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500">Outstanding Balance</span>
                <p className={`text-base font-bold mt-0.5 ${ledgerCustomer.outstandingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  ₹{(ledgerCustomer.outstandingBalance || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500">Credit Limit</span>
                <p className="text-base font-bold text-slate-900 mt-0.5">₹{(ledgerCustomer.creditLimit || 0).toLocaleString('en-IN')}</p>
              </div>
            </div>

            {/* Invoices & Payments History */}
            <div className="flex-1 overflow-y-auto min-h-[220px]">
              {ledgerLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading customer history...</div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Recent Sales & Invoices</h4>
                    {ledgerData.sales?.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No purchase history found for this customer.</p>
                    ) : (
                      <table aria-label="Customer Purchase and Invoices Ledger Table" className="w-full text-left text-xs text-slate-700 border-collapse">
                        <caption className="sr-only">Customer Purchase and Invoices Ledger</caption>
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                          <tr>
                            <th scope="col" className="py-2 px-3">Invoice</th>
                            <th scope="col" className="py-2 px-3">Date</th>
                            <th scope="col" className="py-2 px-3 text-right">Grand Total</th>
                            <th scope="col" className="py-2 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ledgerData.sales?.map((s) => (
                            <tr key={s._id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{s.invoiceNo}</td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {s.saleDate ? new Date(s.saleDate).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                ₹{(s.grandTotal || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${s.paymentStatus === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : s.paymentStatus === 'partial'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}>
                                  {s.paymentStatus || 'unpaid'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Receipts & Payments</h4>
                    {ledgerData.payments?.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No payment receipts recorded for this customer.</p>
                    ) : (
                      <table aria-label="Customer Payment Receipts History Table" className="w-full text-left text-xs text-slate-700 border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                          <tr>
                            <th scope="col" className="py-2 px-3">Receipt #</th>
                            <th scope="col" className="py-2 px-3">Date</th>
                            <th scope="col" className="py-2 px-3">Method</th>
                            <th scope="col" className="py-2 px-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ledgerData.payments?.map((pay) => (
                            <tr key={pay._id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-bold text-emerald-700">{pay.number}</td>
                              <td className="py-2 px-3 text-slate-600">
                                {pay.date ? new Date(pay.date).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-2 px-3 uppercase font-medium text-slate-700">{pay.method}</td>
                              <td className="py-2 px-3 text-right font-bold text-emerald-700">
                                +₹{(pay.amount || 0).toLocaleString('en-IN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setLedgerCustomer(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Customer Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Customer?"
        subtitle="Remove this customer from the directory."
        message={deleteTarget?.name || ''}
        details={deleteTarget ? [
          `Phone: ${deleteTarget.phone || 'N/A'}`,
          `Outstanding Balance: ₹${(deleteTarget.outstandingBalance || 0).toLocaleString('en-IN')}`,
        ] : []}
        confirmLabel="Delete Customer"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
