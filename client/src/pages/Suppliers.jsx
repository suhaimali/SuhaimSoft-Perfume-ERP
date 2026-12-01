import React, { useState, useEffect, useCallback } from 'react';
import {
  Truck,
  Plus,
  Search,
  X,
  Edit2,
  Trash2,
  FileText,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

const INITIAL_SUPPLIER_FORM = {
  name: '',
  company: '',
  contactPerson: '',
  phone: '',
  email: '',
  gstin: '',
  paymentTermsDays: 30,
  openingBalance: 0,
  notes: '',
};

export default function Suppliers() {
  const { can } = useAuth();
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Add Modal State
  const [showModal, setShowModal] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [formData, setFormData] = useState(INITIAL_SUPPLIER_FORM);

  // Edit Modal State
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editFormData, setEditFormData] = useState(INITIAL_SUPPLIER_FORM);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Ledger Modal State
  const [ledgerSupplier, setLedgerSupplier] = useState(null);
  const [ledgerData, setLedgerData] = useState({ purchases: [], payments: [] });
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // Row limit
  const [supRowsPerPage, setSupRowsPerPage] = useState(10);
  const [supPage, setSupPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setSupPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const reloadSuppliers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/suppliers?limit=100&search=${encodeURIComponent(debouncedSearch.trim())}`);
      setSuppliers(res.data.data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load supplier accounts';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchSuppliers() {
      try {
        const res = await api.get(`/suppliers?limit=100&search=${encodeURIComponent(debouncedSearch.trim())}`, {
          signal: controller.signal,
        });
        if (active) {
          setSuppliers(res.data.data.items || []);
          setError(null);
        }
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load supplier accounts';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchSuppliers();
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedSearch]);

  const closeCreateModal = () => {
    setShowModal(false);
    setFormData(INITIAL_SUPPLIER_FORM);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Supplier / vendor name is required.');
      return;
    }
    if (Number(formData.paymentTermsDays) < 0) {
      toast.error('Payment terms days cannot be negative.');
      return;
    }

    setCreateSaving(true);
    try {
      await api.post('/suppliers', {
        ...formData,
        name: formData.name.trim(),
        company: formData.company.trim(),
        contactPerson: formData.contactPerson.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        gstin: formData.gstin.trim().toUpperCase(),
        paymentTermsDays: Number(formData.paymentTermsDays) || 30,
        openingBalance: Number(formData.openingBalance) || 0,
      });
      closeCreateModal();
      toast.success('Supplier account created');
      reloadSuppliers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to create supplier');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditModal = (s) => {
    setEditingSupplier(s);
    setEditFormData({
      name: s.name || '',
      company: s.company || '',
      contactPerson: s.contactPerson || '',
      phone: s.phone || '',
      email: s.email || '',
      gstin: s.gstin || '',
      paymentTermsDays: s.paymentTermsDays ?? 30,
      notes: s.notes || '',
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingSupplier) return;
    if (!editFormData.name.trim()) {
      toast.error('Supplier / vendor name is required.');
      return;
    }
    if (Number(editFormData.paymentTermsDays) < 0) {
      toast.error('Payment terms days cannot be negative.');
      return;
    }

    setEditSaving(true);
    try {
      await api.put(`/suppliers/${editingSupplier._id}`, {
        name: editFormData.name.trim(),
        company: editFormData.company.trim(),
        contactPerson: editFormData.contactPerson.trim(),
        phone: editFormData.phone.trim(),
        email: editFormData.email.trim(),
        gstin: editFormData.gstin.trim().toUpperCase(),
        paymentTermsDays: Number(editFormData.paymentTermsDays) || 30,
        notes: editFormData.notes.trim(),
      });
      setEditingSupplier(null);
      toast.success('Supplier details updated');
      reloadSuppliers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update supplier');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/suppliers/${deleteTarget._id}`);
      toast.success(`Supplier "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      reloadSuppliers();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete supplier');
    } finally {
      setDeleteLoading(false);
    }
  };

  const openLedger = async (s) => {
    setLedgerSupplier(s);
    setLedgerData({ purchases: [], payments: [] });
    setLedgerLoading(true);
    try {
      const res = await api.get(`/suppliers/${s._id}/ledger`);
      setLedgerData(res.data.data || { purchases: [], payments: [] });
    } catch {
      toast.error('Failed to load supplier ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  const { pagedItems: pagedSup, totalItems: totalSup, totalPages: supTotalPages, safePage: supSafePage } = paginateList(suppliers, supPage, supRowsPerPage);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">
            Supplier & Vendor Accounts
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Fragrance essence distillers, bottle manufacturers, packaging suppliers, and outstanding payables.
          </p>
        </div>

        {can('suppliers:create') && (
          <button
            type="button"
            onClick={() => {
              closeCreateModal();
              setShowModal(true);
            }}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Supplier</span>
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative w-full max-w-md">
        <label htmlFor="supplier-search-input" className="sr-only">Search suppliers</label>
        <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
        <input
          id="supplier-search-input"
          name="search"
          type="text"
          autoComplete="off"
          aria-label="Search by supplier name, company, or code"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by supplier name, company, or code..."
          className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 shadow-xs"
        />
        {search && (
          <button
            type="button"
            aria-label="Clear supplier search"
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Suppliers Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="Supplier and Vendor Accounts Table" className="w-full text-left text-xs text-slate-700">
            <caption className="sr-only">Supplier and Vendor Accounts Register</caption>
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th scope="col" className="py-3 px-4">Code</th>
                <th scope="col" className="py-3 px-4">Supplier / Vendor</th>
                <th scope="col" className="py-3 px-4">Company Name</th>
                <th scope="col" className="py-3 px-4">Contact (Phone / Email)</th>
                <th scope="col" className="py-3 px-4 text-right">Total Purchased</th>
                <th scope="col" className="py-3 px-4 text-right">Outstanding Due</th>
                <th scope="col" className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading supplier accounts...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadSuppliers}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0F172A] text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : suppliers.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center">
                    <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No Supplier Accounts Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {search ? 'Try clearing your search filter.' : 'Click "Add New Supplier" above to register a vendor.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedSup.map((s) => (
                  <tr key={s._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-600">{s.code}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{s.name}</div>
                      {s.contactPerson && <div className="text-[11px] text-slate-500">Contact: {s.contactPerson}</div>}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-blue-600">{s.company || 'Distributor'}</td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 font-mono font-medium">{s.phone || '—'}</div>
                      {s.email && <div className="text-[11px] text-slate-500">{s.email}</div>}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                      ₹{(s.totalPurchased || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold">
                      <span className={s.outstandingBalance > 0 ? 'text-rose-600 font-bold' : 'text-emerald-700 font-bold'}>
                        ₹{(s.outstandingBalance || 0).toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        <button
                          type="button"
                          aria-label={`View ledger for ${s.name}`}
                          onClick={() => openLedger(s)}
                          title="View Supplier Ledger & Orders"
                          className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        {can('suppliers:edit') && (
                          <button
                            type="button"
                            aria-label={`Edit supplier ${s.name}`}
                            onClick={() => openEditModal(s)}
                            title="Edit Supplier"
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {can('suppliers:delete') && (
                          <button
                            type="button"
                            aria-label={`Delete supplier ${s.name}`}
                            onClick={() => setDeleteTarget(s)}
                            title="Delete Supplier"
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
          safePage={supSafePage}
          totalPages={supTotalPages}
          totalItems={totalSup}
          rowsPerPage={supRowsPerPage}
          onPageChange={setSupPage}
          onRowsPerPageChange={(n) => { setSupRowsPerPage(n); setSupPage(1); }}
          selectId="suppliers-rows-per-page"
        />
      </div>

      {/* Add Supplier Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Add New Supplier Account</h3>
              <button
                type="button"
                aria-label="Close add supplier modal"
                onClick={closeCreateModal}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-supplier-name" className="block font-medium text-slate-700 mb-1">Vendor / Name *</label>
                  <input
                    id="add-supplier-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Grasse Oils Ltd"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="add-supplier-company" className="block font-medium text-slate-700 mb-1">Company / Brand</label>
                  <input
                    id="add-supplier-company"
                    name="company"
                    type="text"
                    autoComplete="organization"
                    value={formData.company}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    placeholder="e.g. Distillerie France"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="add-supplier-contact" className="block font-medium text-slate-700 mb-1">Contact Person</label>
                <input
                  id="add-supplier-contact"
                  name="contactPerson"
                  type="text"
                  autoComplete="name"
                  value={formData.contactPerson}
                  onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                  placeholder="e.g. Jean-Luc Godard"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-supplier-phone" className="block font-medium text-slate-700 mb-1">Phone Number</label>
                  <input
                    id="add-supplier-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+33 4 93 36 00"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="add-supplier-email" className="block font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    id="add-supplier-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="export@grasse.fr"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-supplier-gstin" className="block font-medium text-slate-700 mb-1">GSTIN / Tax ID</label>
                  <input
                    id="add-supplier-gstin"
                    name="gstin"
                    type="text"
                    autoComplete="off"
                    value={formData.gstin}
                    onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                    placeholder="27ABCDE1234F1Z5"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="add-supplier-terms" className="block font-medium text-slate-700 mb-1">Payment Terms (Days)</label>
                  <input
                    id="add-supplier-terms"
                    name="paymentTermsDays"
                    type="number"
                    min="0"
                    autoComplete="off"
                    value={formData.paymentTermsDays}
                    onChange={(e) => setFormData({ ...formData, paymentTermsDays: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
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
                  {createSaving ? 'Creating...' : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Supplier Modal */}
      {editingSupplier && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Supplier Account</h3>
                <p className="text-[11px] text-slate-500 font-mono">Code: {editingSupplier.code}</p>
              </div>
              <button type="button" aria-label="Close edit supplier modal" onClick={() => setEditingSupplier(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-supplier-name" className="block font-medium text-slate-700 mb-1">Vendor / Name *</label>
                  <input
                    id="edit-supplier-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    value={editFormData.name}
                    onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-supplier-company" className="block font-medium text-slate-700 mb-1">Company / Brand</label>
                  <input
                    id="edit-supplier-company"
                    name="company"
                    type="text"
                    autoComplete="organization"
                    value={editFormData.company}
                    onChange={(e) => setEditFormData({ ...editFormData, company: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-supplier-contact" className="block font-medium text-slate-700 mb-1">Contact Person</label>
                <input
                  id="edit-supplier-contact"
                  name="contactPerson"
                  type="text"
                  autoComplete="name"
                  value={editFormData.contactPerson}
                  onChange={(e) => setEditFormData({ ...editFormData, contactPerson: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-supplier-phone" className="block font-medium text-slate-700 mb-1">Phone Number</label>
                  <input
                    id="edit-supplier-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-supplier-email" className="block font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    id="edit-supplier-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={editFormData.email}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-supplier-gstin" className="block font-medium text-slate-700 mb-1">GSTIN / Tax ID</label>
                  <input
                    id="edit-supplier-gstin"
                    name="gstin"
                    type="text"
                    autoComplete="off"
                    value={editFormData.gstin}
                    onChange={(e) => setEditFormData({ ...editFormData, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-supplier-terms" className="block font-medium text-slate-700 mb-1">Payment Terms (Days)</label>
                  <input
                    id="edit-supplier-terms"
                    name="paymentTermsDays"
                    type="number"
                    min="0"
                    autoComplete="off"
                    value={editFormData.paymentTermsDays}
                    onChange={(e) => setEditFormData({ ...editFormData, paymentTermsDays: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSupplier(null)}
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
            </form>
          </div>
        </div>
      )}

      {/* Supplier Ledger & History Modal */}
      {ledgerSupplier && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Supplier Ledger: {ledgerSupplier.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {ledgerSupplier.code} &bull; {ledgerSupplier.company || 'Distributor'} &bull; {ledgerSupplier.phone || 'No phone'}
                </p>
              </div>
              <button type="button" aria-label="Close supplier ledger modal" onClick={() => setLedgerSupplier(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Stat Bar */}
            <div className="grid grid-cols-2 gap-3 my-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500">Total Invoiced Purchases</span>
                <p className="text-base font-bold text-slate-900 mt-0.5">
                  ₹{(ledgerSupplier.totalPurchased || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-slate-500">Outstanding Payables Due</span>
                <p className={`text-base font-bold mt-0.5 ${ledgerSupplier.outstandingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  ₹{(ledgerSupplier.outstandingBalance || 0).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {/* Purchase Orders & Payouts */}
            <div className="flex-1 overflow-y-auto min-h-[220px]">
              {ledgerLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading supplier purchase orders...</div>
              ) : (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Purchase Orders (PO)</h4>
                    {ledgerData.purchases?.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No purchase history recorded for this vendor.</p>
                    ) : (
                      <table aria-label="Supplier Purchase Orders History Table" className="w-full text-left text-xs text-slate-700 border-collapse">
                        <caption className="sr-only">Purchase Orders History for Supplier</caption>
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                          <tr>
                            <th scope="col" className="py-2 px-3">PO Number</th>
                            <th scope="col" className="py-2 px-3">Date</th>
                            <th scope="col" className="py-2 px-3 text-right">Order Total</th>
                            <th scope="col" className="py-2 px-3 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ledgerData.purchases?.map((po) => (
                            <tr key={po._id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{po.number}</td>
                              <td className="py-2.5 px-3 text-slate-600">
                                {po.orderDate ? new Date(po.orderDate).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                ₹{(po.grandTotal || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${
                                  po.status === 'received'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : po.status === 'partially_received'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}>
                                  {po.status?.replace('_', ' ') || 'ordered'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Payouts & Settlements</h4>
                    {ledgerData.payments?.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No supplier payouts recorded yet.</p>
                    ) : (
                      <table aria-label="Supplier Payout History Table" className="w-full text-left text-xs text-slate-700 border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                          <tr>
                            <th scope="col" className="py-2 px-3">Voucher #</th>
                            <th scope="col" className="py-2 px-3">Date</th>
                            <th scope="col" className="py-2 px-3">Method</th>
                            <th scope="col" className="py-2 px-3 text-right">Amount Paid</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ledgerData.payments?.map((pay) => (
                            <tr key={pay._id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-bold text-slate-700">{pay.number}</td>
                              <td className="py-2 px-3 text-slate-600">
                                {pay.date ? new Date(pay.date).toLocaleDateString('en-IN') : '—'}
                              </td>
                              <td className="py-2 px-3 uppercase font-medium text-slate-700">{pay.method}</td>
                              <td className="py-2 px-3 text-right font-bold text-rose-700">
                                -₹{(pay.amount || 0).toLocaleString('en-IN')}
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
                onClick={() => setLedgerSupplier(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Supplier Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Supplier Account?"
        subtitle="Remove this vendor from your supplier directory."
        message={deleteTarget?.name || ''}
        details={deleteTarget ? [
          `Company: ${deleteTarget.company || 'Distributor'}`,
          `Outstanding Payables: ₹${(deleteTarget.outstandingBalance || 0).toLocaleString('en-IN')}`,
        ] : []}
        confirmLabel="Delete Supplier"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
