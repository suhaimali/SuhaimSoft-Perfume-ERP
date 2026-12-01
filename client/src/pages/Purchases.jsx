import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShoppingCart,
  Plus,
  X,
  Trash2,
  Edit2,
  Eye,
  Search,
  PackageCheck,
  Ban,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TableMetaRow, TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

function getRefId(ref) {
  if (!ref) return '';
  return typeof ref === 'object' ? String(ref._id || ref.id || '') : String(ref);
}

function toDateInput(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const STATUS_STYLES = {
  received: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partially_received: 'bg-blue-50 text-blue-700 border-blue-200',
  ordered: 'bg-amber-50 text-amber-700 border-amber-200',
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  returned: 'bg-purple-50 text-purple-700 border-purple-200',
};

export default function Purchases() {
  const { can } = useAuth();
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // View PO Details Modal
  const [viewingPO, setViewingPO] = useState(null);

  // Create / Edit PO Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingPO, setEditingPO] = useState(null);
  const [formSaving, setFormSaving] = useState(false);
  const [poForm, setPoForm] = useState(() => ({
    supplierId: '',
    warehouseId: '',
    orderDate: toDateInput(new Date()),
    expectedDate: '',
    supplierInvoiceNo: '',
    supplierInvoiceDate: '',
    items: [{ variantId: '', quantity: 10, unitCost: 15000 }],
    additionalCosts: 0,
    notes: '',
  }));

  // Receive Goods Modal
  const [receivingPO, setReceivingPO] = useState(null);
  const [receiveQtys, setReceiveQtys] = useState({});
  const [receiveBatches, setReceiveBatches] = useState({});
  const [receiveNote, setReceiveNote] = useState('');
  const [receiveSaving, setReceiveSaving] = useState(false);

  // Cancel & Delete Modals
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const reloadPurchases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/purchases?limit=200');
      setPurchases(res.data.data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load purchase orders';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchAll() {
      const canViewSuppliers = can('suppliers:view');
      const canViewProducts = can('products:view');

      const [poRes, supRes, whRes, prodRes] = await Promise.allSettled([
        api.get('/purchases?limit=200', { signal: controller.signal }),
        canViewSuppliers ? api.get('/suppliers?limit=200', { signal: controller.signal }) : Promise.resolve(null),
        api.get('/warehouses', { signal: controller.signal }),
        canViewProducts
          ? api.get('/products?limit=200', { signal: controller.signal })
          : api.get('/products/search?q=', { signal: controller.signal }),
      ]);

      if (!active) return;

      if (poRes.status === 'fulfilled') {
        setPurchases(poRes.value.data.data.items || []);
        setError(null);
      } else if (poRes.reason?.name !== 'CanceledError' && poRes.reason?.code !== 'ERR_CANCELED') {
        const msg = poRes.reason?.response?.data?.error?.message || 'Failed to load purchase orders';
        setError(msg);
        toast.error(msg);
      }

      if (supRes.status === 'fulfilled' && supRes.value) {
        setSuppliers(supRes.value.data.data.items || []);
      }

      if (whRes.status === 'fulfilled') {
        const whs = whRes.value.data.data.warehouses || [];
        setWarehouses(whs);
        if (whs.length > 0) {
          setPoForm((prev) => ({ ...prev, warehouseId: prev.warehouseId || whs[0]._id }));
        }
      }

      if (prodRes.status === 'fulfilled') {
        if (canViewProducts) {
          const flattened = (prodRes.value.data.data.items || []).flatMap((p) =>
            (p.variants || []).map((v) => ({
              ...v,
              displayName: `${p.name} — ${v.sizeMl}ml ${v.concentration} (${v.sku})`,
            }))
          );
          setVariants(flattened);
        } else {
          const searchVars = (prodRes.value.data.data.variants || []).map((v) => ({
            ...v,
            displayName: `${v.product?.name || 'Fragrance'} — ${v.sizeMl}ml ${v.concentration} (${v.sku})`,
          }));
          setVariants(searchVars);
        }
      }

      setLoading(false);
    }

    fetchAll();
    return () => {
      active = false;
      controller.abort();
    };
  }, [can]);

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((po) => {
      if (statusFilter && po.status !== statusFilter) return false;
      if (!q) return true;
      const supplierName = (po.supplier?.name || '').toLowerCase();
      const supplierCompany = (po.supplier?.company || '').toLowerCase();
      const whName = (po.warehouse?.name || '').toLowerCase();
      return (
        (po.number || '').toLowerCase().includes(q) ||
        (po.supplierInvoiceNo || '').toLowerCase().includes(q) ||
        supplierName.includes(q) ||
        supplierCompany.includes(q) ||
        whName.includes(q) ||
        (po.notes || '').toLowerCase().includes(q)
      );
    });
  }, [purchases, search, statusFilter]);

  const activeFiltersCount = (search.trim() ? 1 : 0) + (statusFilter ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setCurrentPage(1);
  };

  const {
    pagedItems: pagedPurchases,
    totalPages,
    safePage,
  } = useMemo(
    () => paginateList(filteredPurchases, currentPage, rowsPerPage),
    [filteredPurchases, currentPage, rowsPerPage]
  );

  const isEditingLocked = Boolean(
    editingPO &&
    (editingPO.status === 'received' ||
      editingPO.status === 'partially_received' ||
      editingPO.status === 'cancelled' ||
      editingPO.status === 'returned' ||
      (editingPO.receivedValue || 0) > 0 ||
      (editingPO.receipts || []).length > 0)
  );

  const openCreateModal = () => {
    setEditingPO(null);
    setPoForm({
      supplierId: '',
      warehouseId: warehouses[0]?._id || '',
      orderDate: toDateInput(new Date()),
      expectedDate: '',
      supplierInvoiceNo: '',
      supplierInvoiceDate: '',
      items: [{ variantId: '', quantity: 10, unitCost: 15000 }],
      additionalCosts: 0,
      notes: '',
    });
    setShowFormModal(true);
  };

  const openEditModal = (po) => {
    setViewingPO(null);
    setEditingPO(po);
    setPoForm({
      supplierId: getRefId(po.supplier),
      warehouseId: getRefId(po.warehouse),
      orderDate: toDateInput(po.orderDate),
      expectedDate: toDateInput(po.expectedDate),
      supplierInvoiceNo: po.supplierInvoiceNo || '',
      supplierInvoiceDate: toDateInput(po.supplierInvoiceDate),
      items:
        (po.items || []).length > 0
          ? po.items.map((it) => ({
            variantId: getRefId(it.variant),
            quantity: it.quantity ?? 1,
            unitCost: it.unitCost ?? 0,
            taxRate: it.taxRate,
            name: it.name || '',
          }))
          : [{ variantId: '', quantity: 1, unitCost: 0 }],
      additionalCosts: po.additionalCosts ?? 0,
      notes: po.notes || '',
    });
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setEditingPO(null);
  };

  const addItemRow = () => {
    setPoForm((prev) => ({
      ...prev,
      items: [...prev.items, { variantId: '', quantity: 5, unitCost: 10000 }],
    }));
  };

  const removeItemRow = (idx) => {
    setPoForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const { estimatedItemsSubtotal, estimatedTax, estimatedTotal } = useMemo(() => {
    let sub = 0;
    let tax = 0;
    for (const row of poForm.items) {
      const qty = Math.max(0, Number(row.quantity) || 0);
      const cost = Math.max(0, Number(row.unitCost) || 0);
      const lineBase = qty * cost;
      const found = variants.find((v) => v._id === row.variantId);
      const rate = row.taxRate != null ? Number(row.taxRate) : Number(found?.taxRate ?? 0);
      sub += lineBase;
      tax += Math.round(lineBase * (Math.max(0, rate) / 100) * 100) / 100;
    }
    const freight = Math.max(0, Number(poForm.additionalCosts) || 0);
    return {
      estimatedItemsSubtotal: Math.round(sub * 100) / 100,
      estimatedTax: Math.round(tax * 100) / 100,
      estimatedTotal: Math.round((sub + tax + freight) * 100) / 100,
    };
  }, [poForm.items, poForm.additionalCosts, variants]);

  const handleSavePO = async (e) => {
    e.preventDefault();

    if (editingPO && isEditingLocked) {
      setFormSaving(true);
      try {
        await api.put(`/purchases/${editingPO._id}`, {
          supplierInvoiceNo: poForm.supplierInvoiceNo.trim(),
          supplierInvoiceDate: poForm.supplierInvoiceDate || null,
          expectedDate: poForm.expectedDate || null,
          notes: poForm.notes.trim(),
        });
        toast.success(`Purchase Order ${editingPO.number} details updated`);
        closeFormModal();
        reloadPurchases();
      } catch (err) {
        toast.error(err.response?.data?.error?.message || 'Failed to update purchase order');
      } finally {
        setFormSaving(false);
      }
      return;
    }

    if (!poForm.supplierId) {
      toast.error('Please select a supplier.');
      return;
    }
    if (!poForm.warehouseId) {
      toast.error('Please select a receiving warehouse.');
      return;
    }
    if (!poForm.items || poForm.items.length === 0) {
      toast.error('Please add at least one fragrance item.');
      return;
    }

    const seenVariants = new Set();
    const cleanItems = [];
    for (let i = 0; i < poForm.items.length; i++) {
      const row = poForm.items[i];
      const variantId = String(row.variantId || '').trim();
      const quantity = Math.floor(Number(row.quantity));
      const unitCost = Number(row.unitCost);

      if (!variantId) {
        toast.error(`Line item #${i + 1}: please select a product variant.`);
        return;
      }
      if (seenVariants.has(variantId)) {
        toast.error('Duplicate product variant selected. Combine quantities into one line item.');
        return;
      }
      seenVariants.add(variantId);

      if (!Number.isFinite(quantity) || quantity < 1) {
        toast.error(`Line item #${i + 1}: quantity must be at least 1.`);
        return;
      }
      if (row.unitCost === '' || !Number.isFinite(unitCost) || unitCost < 0) {
        toast.error(`Line item #${i + 1}: unit cost must be 0 or greater.`);
        return;
      }

      cleanItems.push({ variantId, quantity, unitCost });
    }

    const additionalCosts = Number(poForm.additionalCosts) || 0;
    if (!Number.isFinite(additionalCosts) || additionalCosts < 0) {
      toast.error('Additional freight/customs cost cannot be negative.');
      return;
    }

    const payload = {
      supplierId: poForm.supplierId,
      warehouseId: poForm.warehouseId,
      orderDate: poForm.orderDate || undefined,
      expectedDate: poForm.expectedDate || null,
      supplierInvoiceNo: poForm.supplierInvoiceNo.trim(),
      supplierInvoiceDate: poForm.supplierInvoiceDate || null,
      items: cleanItems,
      additionalCosts,
      notes: poForm.notes.trim(),
    };

    setFormSaving(true);
    try {
      if (editingPO) {
        await api.put(`/purchases/${editingPO._id}`, payload);
        toast.success(`Purchase Order ${editingPO.number} updated`);
      } else {
        await api.post('/purchases', payload);
        toast.success('Purchase Order created');
      }
      closeFormModal();
      reloadPurchases();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || `Failed to ${editingPO ? 'update' : 'create'} purchase order`);
    } finally {
      setFormSaving(false);
    }
  };

  const openReceiveModal = (po) => {
    setViewingPO(null);
    setReceivingPO(po);
    const qtyDefaults = {};
    const batchDefaults = {};
    (po.items || []).forEach((item) => {
      const vid = getRefId(item.variant);
      qtyDefaults[vid] = Math.max(0, (item.quantity || 0) - (item.receivedQty || 0));
      batchDefaults[vid] = item.batchNo || '';
    });
    setReceiveQtys(qtyDefaults);
    setReceiveBatches(batchDefaults);
    setReceiveNote('');
  };

  const handleReceiveSubmit = async (e) => {
    e.preventDefault();
    if (!receivingPO) return;

    const itemsToReceive = [];
    for (const item of receivingPO.items || []) {
      const vid = getRefId(item.variant);
      const pending = Math.max(0, (item.quantity || 0) - (item.receivedQty || 0));
      const qty = Math.floor(Number(receiveQtys[vid]) || 0);
      if (qty < 0 || qty > pending) {
        toast.error(`Receive quantity for ${item.name} must be between 0 and ${pending}.`);
        return;
      }
      if (qty > 0) {
        itemsToReceive.push({
          variantId: vid,
          quantity: qty,
          batchNo: (receiveBatches[vid] || '').trim(),
        });
      }
    }

    if (itemsToReceive.length === 0) {
      toast.error('Please enter at least one quantity to receive.');
      return;
    }

    setReceiveSaving(true);
    try {
      await api.post(`/purchases/${receivingPO._id}/receive`, {
        items: itemsToReceive,
        note: receiveNote.trim(),
      });
      toast.success(`Goods received against ${receivingPO.number}`);
      setReceivingPO(null);
      setReceiveQtys({});
      setReceiveBatches({});
      setReceiveNote('');
      reloadPurchases();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to receive goods');
    } finally {
      setReceiveSaving(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelLoading(true);
    try {
      await api.post(`/purchases/${cancelTarget._id}/cancel`);
      toast.success(`Purchase Order ${cancelTarget.number} cancelled`);
      setCancelTarget(null);
      setViewingPO(null);
      reloadPurchases();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to cancel purchase order');
    } finally {
      setCancelLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/purchases/${deleteTarget._id}`);
      toast.success(`Purchase Order ${deleteTarget.number} deleted`);
      setDeleteTarget(null);
      setViewingPO(null);
      reloadPurchases();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete purchase order');
    } finally {
      setDeleteLoading(false);
    }
  };

  const canDeletePO = (po) =>
    can('purchases:delete') &&
    po.status !== 'received' &&
    po.status !== 'partially_received' &&
    (po.receivedValue || 0) <= 0 &&
    (po.receipts || []).length === 0;

  const canCancelPO = (po) =>
    can('purchases:edit') &&
    po.status !== 'received' &&
    po.status !== 'partially_received' &&
    po.status !== 'cancelled' &&
    po.status !== 'returned' &&
    (po.receivedValue || 0) <= 0 &&
    (po.receipts || []).length === 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">
            Purchase Orders &amp; Supplier Invoices
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Create and edit procurement POs, receive shipments into warehouse stock, and track supplier dues.
          </p>
        </div>

        {can('purchases:create') && (
          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Purchase Order</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="purchases-search-input" className="sr-only">Search purchase orders</label>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              id="purchases-search-input"
              name="search"
              type="text"
              autoComplete="off"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
              placeholder="Search by PO #, supplier, invoice #, warehouse, or note..."
              className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear purchase search"
                onClick={() => { setSearch(''); setCurrentPage(1); }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="w-full lg:w-48">
            <label htmlFor="purchases-status-filter" className="sr-only">Filter by status</label>
            <select
              id="purchases-status-filter"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="">All Statuses</option>
              <option value="ordered">Ordered</option>
              <option value="partially_received">Partially Received</option>
              <option value="received">Received</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <TableMetaRow
          showingCount={pagedPurchases.length}
          totalCount={filteredPurchases.length}
          itemLabel="purchase orders"
          activeFiltersCount={activeFiltersCount}
          onResetFilters={resetFilters}
        />
      </div>

      {/* PO Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table aria-label="Purchase Orders and Supplier Invoices Table" className="w-full text-left text-xs text-slate-700">
            <caption className="sr-only">Purchase Orders and Invoices Register</caption>
            <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider text-[10px] border-b border-slate-200 font-semibold">
              <tr>
                <th scope="col" className="px-5 py-3.5">PO # &amp; Date</th>
                <th scope="col" className="px-4 py-3.5">Supplier &amp; Warehouse</th>
                <th scope="col" className="px-4 py-3.5 text-center">Items</th>
                <th scope="col" className="px-4 py-3.5 text-right">Order Value</th>
                <th scope="col" className="px-4 py-3.5 text-right">Received Value</th>
                <th scope="col" className="px-4 py-3.5 text-center">Status</th>
                <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="text-center py-12 text-slate-400">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading purchase orders...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="text-center py-12 space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadPurchases}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center">
                    <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No Purchase Orders Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {activeFiltersCount > 0
                        ? 'Try clearing your search or status filter.'
                        : 'Create a PO to procure stock from your fragrance vendors.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedPurchases.map((po) => {
                  const totalUnits = (po.items || []).reduce((s, i) => s + (i.quantity || 0), 0);
                  const receivedUnits = (po.items || []).reduce((s, i) => s + (i.receivedQty || 0), 0);
                  const canReceive =
                    (can('purchases:edit') || can('inventory:create')) &&
                    po.status !== 'received' &&
                    po.status !== 'cancelled' &&
                    po.status !== 'returned';

                  return (
                    <tr key={po._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900 font-mono text-xs">{po.number}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{formatDate(po.orderDate)}</p>
                        {po.supplierInvoiceNo && (
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-mono">
                            Inv: {po.supplierInvoiceNo}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{po.supplier?.name || 'Supplier'}</p>
                        <p className="text-[11px] text-slate-500">{po.warehouse?.name || 'Warehouse'}</p>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <span className="font-semibold text-slate-800">{(po.items || []).length} SKU{(po.items || []).length === 1 ? '' : 's'}</span>
                        <p className="text-[10px] text-slate-500">
                          {receivedUnits}/{totalUnits} bottles
                        </p>
                      </td>

                      <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                        ₹{(po.grandTotal || 0).toLocaleString('en-IN')}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono">
                        <p className="font-semibold text-emerald-700">
                          ₹{(po.receivedValue || 0).toLocaleString('en-IN')}
                        </p>
                        {(po.balanceDue || 0) > 0 && (
                          <p className="text-[10px] text-rose-600 font-semibold">
                            Due: ₹{po.balanceDue.toLocaleString('en-IN')}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] uppercase font-bold border ${STATUS_STYLES[po.status] || STATUS_STYLES.draft
                            }`}
                        >
                          {(po.status || 'ordered').replace('_', ' ')}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center space-x-1.5">
                          <button
                            type="button"
                            aria-label={`View purchase order ${po.number}`}
                            onClick={() => setViewingPO(po)}
                            title="View Details"
                            className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          {canReceive && (
                            <button
                              type="button"
                              aria-label={`Receive goods for order ${po.number}`}
                              onClick={() => openReceiveModal(po)}
                              title="Receive Goods into Stock"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>Receive</span>
                            </button>
                          )}

                          {can('purchases:edit') && (
                            <button
                              type="button"
                              aria-label={`Edit purchase order ${po.number}`}
                              onClick={() => openEditModal(po)}
                              title="Edit Purchase Order"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}

                          {canDeletePO(po) && (
                            <button
                              type="button"
                              aria-label={`Delete purchase order ${po.number}`}
                              onClick={() => setDeleteTarget(po)}
                              title="Delete Purchase Order"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors cursor-pointer"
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
          totalItems={filteredPurchases.length}
          rowsPerPage={rowsPerPage}
          onPageChange={setCurrentPage}
          onRowsPerPageChange={(n) => {
            setRowsPerPage(n);
            setCurrentPage(1);
          }}
          selectId="purchases-rows-per-page"
        />
      </div>

      {/* View PO Details Modal */}
      {viewingPO && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-2xl my-8 space-y-4 text-xs">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200 gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-base font-bold text-slate-900 font-mono">{viewingPO.number}</h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] uppercase font-bold border ${STATUS_STYLES[viewingPO.status] || STATUS_STYLES.draft
                      }`}
                  >
                    {(viewingPO.status || 'ordered').replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {viewingPO.supplier?.name || 'Supplier'} &bull; {viewingPO.warehouse?.name || 'Warehouse'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close purchase details modal"
                onClick={() => setViewingPO(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Order Date</span>
                <span className="font-semibold text-slate-900">{formatDate(viewingPO.orderDate)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Expected Date</span>
                <span className="font-semibold text-slate-900">{formatDate(viewingPO.expectedDate)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Supplier Invoice #</span>
                <span className="font-semibold text-slate-900 font-mono">{viewingPO.supplierInvoiceNo || '—'}</span>
                {viewingPO.supplierInvoiceDate && (
                  <span className="block text-[10px] text-slate-500">{formatDate(viewingPO.supplierInvoiceDate)}</span>
                )}
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Payment Status</span>
                <span className="font-semibold uppercase text-slate-900">{viewingPO.paymentStatus || 'unpaid'}</span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Item &amp; SKU</th>
                      <th className="py-2.5 px-3 text-right">Ordered</th>
                      <th className="py-2.5 px-3 text-right">Received</th>
                      <th className="py-2.5 px-3 text-right">Unit Cost</th>
                      <th className="py-2.5 px-3 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(viewingPO.items || []).map((item, i) => (
                      <tr key={getRefId(item.variant) || i}>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {item.sku || '—'}
                            {item.batchNo ? ` • Batch: ${item.batchNo}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">{item.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">{item.receivedQty || 0}</td>
                        <td className="py-2.5 px-3 text-right font-mono">₹{(item.unitCost || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 text-right font-bold font-mono">
                          ₹{(item.lineTotal || item.quantity * item.unitCost || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Subtotal</span>
                <span className="font-bold text-slate-900 font-mono">₹{(viewingPO.subtotal || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Tax + Freight</span>
                <span className="font-bold text-slate-900 font-mono">
                  ₹{((viewingPO.taxTotal || 0) + (viewingPO.additionalCosts || 0)).toLocaleString('en-IN')}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Grand Total</span>
                <span className="font-bold text-blue-600 font-mono">₹{(viewingPO.grandTotal || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 font-semibold block">Received / Due</span>
                <span className="font-bold text-emerald-700 font-mono">
                  ₹{(viewingPO.receivedValue || 0).toLocaleString('en-IN')}
                </span>
                {(viewingPO.balanceDue || 0) > 0 && (
                  <span className="text-rose-600 font-mono ml-1">/ ₹{viewingPO.balanceDue.toLocaleString('en-IN')}</span>
                )}
              </div>
            </div>

            {viewingPO.notes && (
              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 text-slate-700">
                <span className="text-[10px] uppercase font-bold text-amber-800 block mb-0.5">Notes</span>
                {viewingPO.notes}
              </div>
            )}

            {(viewingPO.receipts || []).length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-500">Stock Receipt History</span>
                <div className="space-y-1.5 max-h-32 overflow-y-auto">
                  {viewingPO.receipts.map((r, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-emerald-900">
                          Receipt #{idx + 1} — {formatDate(r.date)}
                        </span>
                        {r.note && <p className="text-[11px] text-emerald-700">{r.note}</p>}
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-800">
                        {(r.items || []).reduce((s, it) => s + (it.quantity || 0), 0)} bottles
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <div className="flex items-center space-x-2">
                {canCancelPO(viewingPO) && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(viewingPO)}
                    className="inline-flex items-center space-x-1 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Cancel Order</span>
                  </button>
                )}
                {canDeletePO(viewingPO) && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(viewingPO)}
                    className="inline-flex items-center space-x-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2">
                {can('purchases:edit') && (
                  <button
                    type="button"
                    onClick={() => openEditModal(viewingPO)}
                    className="inline-flex items-center space-x-1 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-semibold cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit PO</span>
                  </button>
                )}
                {(can('purchases:edit') || can('inventory:create')) &&
                  viewingPO.status !== 'received' &&
                  viewingPO.status !== 'cancelled' &&
                  viewingPO.status !== 'returned' && (
                    <button
                      type="button"
                      onClick={() => openReceiveModal(viewingPO)}
                      className="inline-flex items-center space-x-1 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      <span>Receive Goods</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setViewingPO(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receive Goods Modal */}
      {receivingPO && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Receive Goods &ndash; {receivingPO.number}</h3>
                <p className="text-xs text-slate-500">Update stock counts received into {receivingPO.warehouse?.name || 'Warehouse'}</p>
              </div>
              <button
                type="button"
                aria-label="Close receive goods modal"
                onClick={() => setReceivingPO(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleReceiveSubmit} noValidate className="space-y-4 mt-4 text-xs">
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {(receivingPO.items || []).map((item) => {
                  const vid = getRefId(item.variant);
                  const pending = Math.max(0, (item.quantity || 0) - (item.receivedQty || 0));
                  const qtyFieldId = `receive-qty-${vid}`;
                  const batchFieldId = `receive-batch-${vid}`;
                  return (
                    <div key={vid} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900">{item.name}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Ordered: {item.quantity} | Received: {item.receivedQty || 0} | Pending: {pending}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-28">
                          <label htmlFor={batchFieldId} className="block text-[10px] text-slate-500 mb-0.5 font-medium">
                            Batch No
                          </label>
                          <input
                            id={batchFieldId}
                            type="text"
                            autoComplete="off"
                            placeholder="Optional"
                            disabled={pending === 0}
                            value={receiveBatches[vid] ?? ''}
                            onChange={(e) => setReceiveBatches((prev) => ({ ...prev, [vid]: e.target.value }))}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-slate-900 font-mono text-xs focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="w-24">
                          <label htmlFor={qtyFieldId} className="block text-[10px] text-slate-500 mb-0.5 font-medium">
                            Receive Now
                          </label>
                          <input
                            id={qtyFieldId}
                            name={`receive_${vid}`}
                            type="number"
                            autoComplete="off"
                            max={pending}
                            min="0"
                            disabled={pending === 0}
                            value={receiveQtys[vid] ?? pending}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                setReceiveQtys((prev) => ({ ...prev, [vid]: '' }));
                                return;
                              }
                              const val = Math.max(0, Math.min(Math.floor(Number(raw) || 0), pending));
                              setReceiveQtys((prev) => ({ ...prev, [vid]: val }));
                            }}
                            className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-slate-900 text-right font-bold focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="receive-note" className="block font-medium text-slate-700 mb-1">
                  Receipt / Delivery Note (Optional)
                </label>
                <input
                  id="receive-note"
                  type="text"
                  autoComplete="off"
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  placeholder="e.g. Verified cartons and seal numbers"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setReceivingPO(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receiveSaving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {receiveSaving ? 'Receiving...' : 'Confirm Stock Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit PO Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <ShoppingCart className="w-4 h-4 text-blue-600" />
                <span>
                  {editingPO ? `Edit Purchase Order — ${editingPO.number}` : 'Create Purchase Order'}
                </span>
              </h3>
              <button
                type="button"
                aria-label="Close purchase order modal"
                onClick={closeFormModal}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isEditingLocked && (
              <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                Stock has already been received (or order is finalized). Supplier, warehouse, line items, and freight are locked — you can still update the supplier invoice number, expected date, and notes.
              </div>
            )}

            <form onSubmit={handleSavePO} noValidate className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="po-supplier-select" className="block font-medium text-slate-700 mb-1">
                    Supplier *
                  </label>
                  <select
                    id="po-supplier-select"
                    name="supplierId"
                    disabled={isEditingLocked}
                    value={poForm.supplierId}
                    onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Select Supplier</option>
                    {editingPO &&
                      poForm.supplierId &&
                      !suppliers.some((s) => s._id === poForm.supplierId) && (
                        <option value={poForm.supplierId}>
                          {editingPO.supplier?.name || 'Current Supplier'}
                        </option>
                      )}
                    {suppliers.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.company || 'Distributor'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="po-warehouse-select" className="block font-medium text-slate-700 mb-1">
                    Destination Warehouse *
                  </label>
                  <select
                    id="po-warehouse-select"
                    name="warehouseId"
                    disabled={isEditingLocked}
                    value={poForm.warehouseId}
                    onChange={(e) => setPoForm({ ...poForm, warehouseId: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Select Warehouse</option>
                    {editingPO &&
                      poForm.warehouseId &&
                      !warehouses.some((w) => w._id === poForm.warehouseId) && (
                        <option value={poForm.warehouseId}>
                          {editingPO.warehouse?.name || 'Current Warehouse'}
                        </option>
                      )}
                    {warehouses.map((w) => (
                      <option key={w._id} value={w._id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="po-supplier-invoice" className="block font-medium text-slate-700 mb-1">
                    Supplier Invoice #
                  </label>
                  <input
                    id="po-supplier-invoice"
                    name="supplierInvoiceNo"
                    type="text"
                    autoComplete="off"
                    value={poForm.supplierInvoiceNo}
                    onChange={(e) => setPoForm({ ...poForm, supplierInvoiceNo: e.target.value })}
                    placeholder="e.g. SUP-INV-204"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="po-supplier-invoice-date" className="block font-medium text-slate-700 mb-1">
                    Invoice Date
                  </label>
                  <input
                    id="po-supplier-invoice-date"
                    name="supplierInvoiceDate"
                    type="date"
                    value={poForm.supplierInvoiceDate}
                    onChange={(e) => setPoForm({ ...poForm, supplierInvoiceDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="po-order-date" className="block font-medium text-slate-700 mb-1">
                    Order Date
                  </label>
                  <input
                    id="po-order-date"
                    name="orderDate"
                    type="date"
                    disabled={isEditingLocked}
                    value={poForm.orderDate}
                    onChange={(e) => setPoForm({ ...poForm, orderDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label htmlFor="po-expected-date" className="block font-medium text-slate-700 mb-1">
                    Expected Delivery
                  </label>
                  <input
                    id="po-expected-date"
                    name="expectedDate"
                    type="date"
                    value={poForm.expectedDate}
                    onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Items */}
              {!isEditingLocked && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Fragrance Items</span>
                    <button
                      type="button"
                      onClick={addItemRow}
                      className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Line Item</span>
                    </button>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {poForm.items.map((item, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-6">
                          <label htmlFor={`po-item-${idx}-variant`} className="block text-[10px] text-slate-500 mb-0.5">
                            Product Variant *
                          </label>
                          <select
                            id={`po-item-${idx}-variant`}
                            name={`po_item_${idx}_variant`}
                            value={item.variantId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              const found = variants.find((v) => v._id === selectedId);
                              setPoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((row, rowIdx) =>
                                  rowIdx === idx
                                    ? {
                                      ...row,
                                      variantId: selectedId,
                                      unitCost: found ? found.purchaseCost : row.unitCost,
                                      taxRate: found ? found.taxRate : row.taxRate,
                                    }
                                    : row
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded text-slate-900 text-xs focus:outline-none focus:border-blue-600"
                          >
                            <option value="">Select Variant</option>
                            {item.variantId && !variants.some((v) => v._id === item.variantId) && (
                              <option value={item.variantId}>{item.name || item.variantId}</option>
                            )}
                            {variants.map((v) => (
                              <option key={v._id} value={v._id}>{v.displayName}</option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label htmlFor={`po-item-${idx}-qty`} className="block text-[10px] text-slate-500 mb-0.5">
                            Qty *
                          </label>
                          <input
                            id={`po-item-${idx}-qty`}
                            name={`po_item_${idx}_qty`}
                            type="number"
                            autoComplete="off"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((row, rowIdx) =>
                                  rowIdx === idx ? { ...row, quantity: val } : row
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded text-slate-900 text-xs focus:outline-none focus:border-blue-600"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label htmlFor={`po-item-${idx}-cost`} className="block text-[10px] text-slate-500 mb-0.5">
                            Unit Cost (₹) *
                          </label>
                          <input
                            id={`po-item-${idx}-cost`}
                            name={`po_item_${idx}_cost`}
                            type="number"
                            min="0"
                            autoComplete="off"
                            value={item.unitCost}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPoForm((prev) => ({
                                ...prev,
                                items: prev.items.map((row, rowIdx) =>
                                  rowIdx === idx ? { ...row, unitCost: val } : row
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded text-slate-900 text-xs focus:outline-none focus:border-blue-600"
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end pt-3">
                          {poForm.items.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove PO item row ${idx + 1}`}
                              onClick={() => removeItemRow(idx)}
                              className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="po-additional-costs" className="block font-medium text-slate-700 mb-1">
                    Freight / Customs Charges (₹)
                  </label>
                  <input
                    id="po-additional-costs"
                    name="additionalCosts"
                    type="number"
                    min="0"
                    disabled={isEditingLocked}
                    value={poForm.additionalCosts}
                    onChange={(e) => setPoForm({ ...poForm, additionalCosts: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label htmlFor="po-notes" className="block font-medium text-slate-700 mb-1">
                    Notes
                  </label>
                  <input
                    id="po-notes"
                    name="notes"
                    type="text"
                    value={poForm.notes}
                    onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })}
                    placeholder="Optional shipment remarks..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {!isEditingLocked && (
                <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    Subtotal: <strong className="text-slate-900 font-mono">₹{estimatedItemsSubtotal.toLocaleString('en-IN')}</strong>
                    {' '}+ Tax: <strong className="text-slate-900 font-mono">₹{estimatedTax.toLocaleString('en-IN')}</strong>
                    {' '}+ Freight: <strong className="text-slate-900 font-mono">₹{Math.max(0, Number(poForm.additionalCosts) || 0).toLocaleString('en-IN')}</strong>
                  </span>
                  <span className="font-bold text-blue-700 font-mono">
                    Grand Total: ₹{estimatedTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeFormModal}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {formSaving
                    ? editingPO
                      ? 'Saving...'
                      : 'Creating...'
                    : editingPO
                      ? 'Save Changes'
                      : 'Create Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel PO Confirmation Modal */}
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel Purchase Order?"
        subtitle="Mark this unreceived purchase order as cancelled."
        message={cancelTarget?.number || ''}
        details={
          cancelTarget
            ? [
              `Supplier: ${cancelTarget.supplier?.name || 'Supplier'}`,
              `Value: ₹${(cancelTarget.grandTotal || 0).toLocaleString('en-IN')}`,
            ]
            : []
        }
        confirmLabel="Confirm Cancel"
        loading={cancelLoading}
        onConfirm={handleCancelConfirm}
        onCancel={() => setCancelTarget(null)}
      />

      {/* Delete PO Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Purchase Order?"
        subtitle="Remove this unreceived purchase order permanently."
        message={deleteTarget?.number || ''}
        details={
          deleteTarget
            ? [
              `Supplier: ${deleteTarget.supplier?.name || 'Supplier'}`,
              `Value: ₹${(deleteTarget.grandTotal || 0).toLocaleString('en-IN')}`,
            ]
            : []
        }
        confirmLabel="Confirm Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
