import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Boxes,
  AlertTriangle,
  Plus,
  Search,
  History,
  Edit2,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TableMetaRow, TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

export default function Inventory() {
  const { can } = useAuth();
  const [activeTab, setActiveTab] = useState('levels');
  const [stockLevels, setStockLevels] = useState([]);
  const [movements, setMovements] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [allVariants, setAllVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Adjustment modal
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjSaving, setAdjSaving] = useState(false);
  const [adjData, setAdjData] = useState({
    levelId: '',
    variantId: '',
    warehouseId: '',
    batchNo: '',
    quantity: 1,
    type: 'damaged',
    reason: 'Bottle seal broken during unboxing',
  });

  // Stock Levels Filters & Pagination
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Movement Ledger Filters & Pagination
  const [movSearch, setMovSearch] = useState('');
  const [movType, setMovType] = useState('');
  const [movRowsPerPage, setMovRowsPerPage] = useState(10);
  const [movPage, setMovPage] = useState(1);

  // Edit Stock State
  const [editItem, setEditItem] = useState(null);
  const [editForm, setEditForm] = useState({
    quantity: 0,
    batchNo: '',
    expiryDate: '',
    warehouseId: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  // Delete Stock State
  const [deleteItem, setDeleteItem] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Edit Movement State
  const [editMovementItem, setEditMovementItem] = useState(null);
  const [editMovementForm, setEditMovementForm] = useState({
    reason: '',
    batchNo: '',
    type: 'adjustment_in',
  });
  const [editMovementSaving, setEditMovementSaving] = useState(false);

  // Delete Movement State
  const [deleteMovementItem, setDeleteMovementItem] = useState(null);
  const [deleteMovementLoading, setDeleteMovementLoading] = useState(false);

  const applyInventoryData = useCallback((lvlRes, movRes, whRes, prodRes) => {
    setStockLevels(lvlRes.data.data.items || []);
    setMovements(movRes.data.data.items || []);
    const whs = whRes.data.data.warehouses || [];
    setWarehouses(whs);
    setAdjData((prev) => ({
      ...prev,
      warehouseId: prev.warehouseId || whs[0]?._id || '',
    }));
    if (prodRes?.status === 'fulfilled' && prodRes.value) {
      const items = prodRes.value.data?.data?.items;
      if (Array.isArray(items)) {
        const flattened = items.flatMap((p) =>
          (p.variants || []).map((v) => ({
            ...v,
            productName: p.name,
            displayName: `${p.name} (${v.sku}) — ${v.sizeMl}ml ${v.concentration}`,
          }))
        );
        setAllVariants(flattened);
      } else {
        const vars = (prodRes.value.data?.data?.variants || []).map((v) => ({
          ...v,
          productName: v.product?.name || 'Fragrance',
          displayName: `${v.product?.name || 'Fragrance'} (${v.sku}) — ${v.sizeMl}ml ${v.concentration}`,
        }));
        setAllVariants(vars);
      }
    }
    setError(null);
  }, []);

  const reloadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const canViewProducts = can('products:view');
      const [lvlRes, movRes, whRes, prodRes] = await Promise.all([
        api.get('/inventory/levels?limit=200'),
        api.get('/inventory/movements?limit=200'),
        api.get('/warehouses'),
        (canViewProducts ? api.get('/products?limit=200') : api.get('/products/search?q='))
          .then((value) => ({ status: 'fulfilled', value }))
          .catch(() => ({ status: 'rejected' })),
      ]);
      applyInventoryData(lvlRes, movRes, whRes, prodRes);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load inventory records';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [applyInventoryData, can]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchInitial() {
      try {
        const canViewProducts = can('products:view');
        const [lvlRes, movRes, whRes, prodRes] = await Promise.all([
          api.get('/inventory/levels?limit=200', { signal: controller.signal }),
          api.get('/inventory/movements?limit=200', { signal: controller.signal }),
          api.get('/warehouses', { signal: controller.signal }),
          (canViewProducts
            ? api.get('/products?limit=200', { signal: controller.signal })
            : api.get('/products/search?q=', { signal: controller.signal })
          )
            .then((value) => ({ status: 'fulfilled', value }))
            .catch(() => ({ status: 'rejected' })),
        ]);
        if (active) applyInventoryData(lvlRes, movRes, whRes, prodRes);
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load inventory records';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchInitial();
    return () => {
      active = false;
      controller.abort();
    };
  }, [applyInventoryData, can]);

  // Filtered Stock Levels
  const filteredLevels = useMemo(() => {
    return stockLevels.filter((lvl) => {
      const q = search.toLowerCase().trim();
      const productName = lvl.variant?.product?.name?.toLowerCase() || '';
      const sku = lvl.variant?.sku?.toLowerCase() || '';
      const batch = lvl.batchNo?.toLowerCase() || '';
      const whName = lvl.warehouse?.name?.toLowerCase() || '';
      const matchesSearch = !q || productName.includes(q) || sku.includes(q) || batch.includes(q) || whName.includes(q);
      const matchesWh = !selectedWarehouse || String(lvl.warehouse?._id || lvl.warehouse) === selectedWarehouse;

      let matchesStatus = true;
      const minStock = lvl.variant?.minStock ?? 5;
      if (selectedStatus === 'out') {
        matchesStatus = lvl.quantity <= 0;
      } else if (selectedStatus === 'low') {
        matchesStatus = lvl.quantity > 0 && lvl.quantity <= minStock;
      } else if (selectedStatus === 'optimal') {
        matchesStatus = lvl.quantity > minStock;
      }

      return matchesSearch && matchesStatus && matchesWh;
    });
  }, [stockLevels, search, selectedStatus, selectedWarehouse]);

  // Filtered Movements
  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (movType && m.type !== movType) return false;
      if (movSearch.trim()) {
        const q = movSearch.toLowerCase().trim();
        return (
          (m.product?.name || '').toLowerCase().includes(q) ||
          (m.variant?.sku || '').toLowerCase().includes(q) ||
          (m.reason || '').toLowerCase().includes(q) ||
          (m.refNumber || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [movements, movSearch, movType]);

  // Valid non-orphaned levels for adjustment selector
  const adjustableLevels = useMemo(
    () =>
      stockLevels.filter(
        (lvl) =>
          lvl.variant &&
          (!adjData.warehouseId || String(lvl.warehouse?._id || lvl.warehouse) === String(adjData.warehouseId))
      ),
    [stockLevels, adjData.warehouseId]
  );

  // Pagination calculation
  const { totalPages, safePage, pagedItems: paginatedLevels } = useMemo(
    () => paginateList(filteredLevels, currentPage, rowsPerPage),
    [filteredLevels, currentPage, rowsPerPage]
  );

  const { totalPages: movTotalPages, safePage: movSafePage, pagedItems: paginatedMovements } = useMemo(
    () => paginateList(filteredMovements, movPage, movRowsPerPage),
    [filteredMovements, movPage, movRowsPerPage]
  );

  const activeFiltersCount = [search.trim(), selectedStatus, selectedWarehouse].filter(Boolean).length;
  const activeMovFiltersCount = [movSearch.trim(), movType].filter(Boolean).length;

  const openAdjustModal = () => {
    setAdjData({
      levelId: '',
      variantId: '',
      warehouseId: warehouses[0]?._id || '',
      batchNo: '',
      quantity: 1,
      type: 'damaged',
      reason: 'Bottle seal broken during unboxing',
    });
    setShowAdjustModal(true);
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjData.variantId || !adjData.warehouseId) {
      toast.error('Please select both warehouse and stock item.');
      return;
    }
    const qty = Math.floor(Number(adjData.quantity) || 0);
    if (qty <= 0) {
      toast.error('Quantity must be at least 1.');
      return;
    }
    if (!adjData.reason.trim()) {
      toast.error('Please enter a reason for the adjustment.');
      return;
    }

    setAdjSaving(true);
    try {
      await api.post('/inventory/adjustments', {
        variantId: adjData.variantId,
        warehouseId: adjData.warehouseId,
        batchNo: adjData.batchNo || '',
        quantity: qty,
        type: adjData.type,
        reason: adjData.reason.trim(),
      });
      toast.success('Stock inventory adjusted');
      setShowAdjustModal(false);
      reloadInventory();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to adjust stock');
    } finally {
      setAdjSaving(false);
    }
  };

  const openEditModal = (lvl) => {
    setEditItem(lvl);
    setEditForm({
      quantity: lvl.quantity,
      batchNo: lvl.batchNo || '',
      expiryDate: lvl.expiryDate ? lvl.expiryDate.slice(0, 10) : '',
      warehouseId: lvl.warehouse?._id || '',
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    if (editForm.quantity === '' || Number(editForm.quantity) < 0 || Number.isNaN(Number(editForm.quantity))) {
      toast.error('Quantity cannot be negative.');
      return;
    }

    setEditSaving(true);
    try {
      await api.put(`/inventory/levels/${editItem._id}`, {
        quantity: Math.floor(Number(editForm.quantity)),
        batchNo: editForm.batchNo.trim(),
        expiryDate: editForm.expiryDate || null,
        warehouseId: editForm.warehouseId,
      });
      toast.success('Stock level updated');
      setEditItem(null);
      reloadInventory();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update stock level');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteItem) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/inventory/levels/${deleteItem._id}`);
      toast.success('Stock level record deleted');
      setDeleteItem(null);
      reloadInventory();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete stock level');
    } finally {
      setDeleteLoading(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setSelectedStatus('');
    setSelectedWarehouse('');
    setCurrentPage(1);
  };

  const clearMovFilters = () => {
    setMovSearch('');
    setMovType('');
    setMovPage(1);
  };

  const openEditMovementModal = (m) => {
    setEditMovementItem(m);
    setEditMovementForm({
      reason: m.reason || '',
      batchNo: m.batchNo || '',
      type: m.type || 'adjustment_in',
    });
  };

  const handleEditMovementSubmit = async (e) => {
    e.preventDefault();
    if (!editMovementItem) return;
    if (!editMovementForm.reason.trim()) {
      toast.error('Reason / Notes cannot be empty.');
      return;
    }
    setEditMovementSaving(true);
    try {
      await api.put(`/inventory/movements/${editMovementItem._id}`, {
        ...editMovementForm,
        reason: editMovementForm.reason.trim(),
        batchNo: editMovementForm.batchNo.trim(),
      });
      toast.success('Movement record updated');
      setEditMovementItem(null);
      reloadInventory();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update movement');
    } finally {
      setEditMovementSaving(false);
    }
  };

  const handleDeleteMovementConfirm = async () => {
    if (!deleteMovementItem) return;
    setDeleteMovementLoading(true);
    try {
      await api.delete(`/inventory/movements/${deleteMovementItem._id}`);
      toast.success('Movement record deleted');
      setDeleteMovementItem(null);
      reloadInventory();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete movement');
    } finally {
      setDeleteMovementLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">
            Inventory &amp; Stock
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Monitor warehouse batch balances, audit movements, and record stock adjustments.
          </p>
        </div>

        {can('inventory:create') && (
          <button
            type="button"
            onClick={openAdjustModal}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Stock Adjustment</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('levels')}
          className={`px-3 py-2 rounded-xl font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer ${activeTab === 'levels'
            ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>Stock Levels</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${activeTab === 'levels' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
            }`}>{stockLevels.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`px-3 py-2 rounded-xl font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer ${activeTab === 'ledger'
            ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Movement Ledger</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${activeTab === 'ledger' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
            }`}>{movements.length}</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      {activeTab === 'levels' ? (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <label htmlFor="inventory-search-input" className="sr-only">Search stock</label>
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="inventory-search-input"
                name="search"
                type="text"
                autoComplete="off"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by perfume, SKU, batch, or warehouse..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear stock search"
                  onClick={() => { setSearch(''); setCurrentPage(1); }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="w-full lg:w-48">
              <label htmlFor="inventory-wh-filter" className="sr-only">Filter by warehouse</label>
              <select
                id="inventory-wh-filter"
                value={selectedWarehouse}
                onChange={(e) => {
                  setSelectedWarehouse(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>{w.name}</option>
                ))}
              </select>
            </div>

            <div className="w-full lg:w-44">
              <label htmlFor="inventory-status-filter" className="sr-only">Filter by status</label>
              <select
                id="inventory-status-filter"
                name="status"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="">All Status</option>
                <option value="optimal">In Stock (Optimal)</option>
                <option value="low">Low Stock (&le; min)</option>
                <option value="out">Out of Stock (0)</option>
              </select>
            </div>
          </div>

          <TableMetaRow
            showingCount={paginatedLevels.length}
            totalCount={filteredLevels.length}
            itemLabel="stock batches"
            activeFiltersCount={activeFiltersCount}
            onResetFilters={clearFilters}
          />
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <label htmlFor="inventory-mov-search" className="sr-only">Search movements</label>
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="inventory-mov-search"
                type="text"
                autoComplete="off"
                value={movSearch}
                onChange={(e) => { setMovSearch(e.target.value); setMovPage(1); }}
                placeholder="Search movement by product, SKU, reason, or reference..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
              />
              {movSearch && (
                <button
                  type="button"
                  aria-label="Clear movement search"
                  onClick={() => { setMovSearch(''); setMovPage(1); }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="w-full lg:w-48">
              <label htmlFor="inventory-mov-type" className="sr-only">Filter by movement type</label>
              <select
                id="inventory-mov-type"
                value={movType}
                onChange={(e) => { setMovType(e.target.value); setMovPage(1); }}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="">All Movement Types</option>
                <option value="opening">Opening Stock</option>
                <option value="purchase_receipt">Purchase Receipt</option>
                <option value="purchase_return">Purchase Return</option>
                <option value="sale">Sale</option>
                <option value="sale_return">Customer Return</option>
                <option value="adjustment_in">Adjustment In</option>
                <option value="adjustment_out">Adjustment Out</option>
                <option value="damaged">Damaged</option>
                <option value="leaked">Leaked</option>
                <option value="lost">Lost</option>
                <option value="expired">Expired</option>
                <option value="transfer_in">Transfer In</option>
                <option value="transfer_out">Transfer Out</option>
              </select>
            </div>
          </div>

          <TableMetaRow
            showingCount={paginatedMovements.length}
            totalCount={filteredMovements.length}
            itemLabel="movements"
            activeFiltersCount={activeMovFiltersCount}
            onResetFilters={clearMovFilters}
          />
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="py-14 text-center text-xs text-slate-400 bg-white border border-slate-200 rounded-2xl">
          <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          Loading inventory records...
        </div>
      ) : error ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <p className="text-xs font-semibold text-rose-600">{error}</p>
          <button
            type="button"
            onClick={reloadInventory}
            className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : activeTab === 'levels' ? (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table aria-label="Inventory Stock Balances Table" className="w-full text-left text-xs text-slate-700">
              <caption className="sr-only">Inventory Stock Balances Register</caption>
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th scope="col" className="py-3.5 px-5">Perfume &amp; SKU</th>
                  <th scope="col" className="py-3.5 px-4">Warehouse &amp; Batch</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Qty</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Retail Price</th>
                  <th scope="col" className="py-3.5 px-4 text-center">Status</th>
                  <th scope="col" className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLevels.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-14 text-center">
                      <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="font-semibold text-slate-800">No Stock Balances Found</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {activeFiltersCount > 0 ? 'Try clearing your active search or status filters.' : 'Add stock via Products or Purchase Orders.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedLevels.map((lvl) => (
                    <tr key={lvl._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-bold text-slate-900 text-sm">{lvl.variant?.product?.name || 'Unlinked Product'}</p>
                        <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {lvl.variant?.sku} &bull; {lvl.variant?.sizeMl}ml {lvl.variant?.concentration}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-800">{lvl.warehouse?.name || 'Main Store'}</p>
                        <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {lvl.batchNo || 'Default'}
                          {lvl.expiryDate ? ` • Exp ${new Date(lvl.expiryDate).toLocaleDateString()}` : ''}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right font-bold text-sm text-slate-900">
                        {lvl.quantity} <span className="text-xs text-slate-500 font-normal">bottles</span>
                      </td>

                      <td className="py-3.5 px-4 text-right font-semibold text-slate-800 font-mono">
                        ₹{(lvl.variant?.retailPrice || 0).toLocaleString('en-IN')}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {lvl.quantity <= 0 ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200">
                            Out of Stock
                          </span>
                        ) : lvl.quantity <= (lvl.variant?.minStock ?? 5) ? (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-700 border border-amber-200">
                            Low Stock
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                            In Stock
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center space-x-1.5">
                          {can('inventory:edit') && (
                            <button
                              type="button"
                              aria-label={`Edit stock for ${lvl.variant?.product?.name || 'item'}`}
                              onClick={() => openEditModal(lvl)}
                              title="Edit Stock"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          {can('inventory:delete') && (
                            <button
                              type="button"
                              aria-label={`Delete stock for ${lvl.variant?.product?.name || 'item'}`}
                              onClick={() => setDeleteItem(lvl)}
                              title="Delete Record"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors cursor-pointer"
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
            safePage={safePage}
            totalPages={totalPages}
            totalItems={filteredLevels.length}
            rowsPerPage={rowsPerPage}
            onPageChange={setCurrentPage}
            onRowsPerPageChange={(n) => { setRowsPerPage(n); setCurrentPage(1); }}
            selectId="inventory-rows-per-page"
          />
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table aria-label="Audit Movement Ledger Table" className="w-full text-left text-xs text-slate-700">
              <caption className="sr-only">Audit Movement Ledger Register</caption>
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th scope="col" className="py-3.5 px-5">Timestamp</th>
                  <th scope="col" className="py-3.5 px-4">Item &amp; SKU</th>
                  <th scope="col" className="py-3.5 px-4">Type</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Change</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Balance</th>
                  <th scope="col" className="py-3.5 px-4">Reason</th>
                  <th scope="col" className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-14 text-center">
                      <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="font-semibold text-slate-800">No Stock Movements Found</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {activeMovFiltersCount > 0 ? 'Try clearing your active search or type filters.' : 'Sales, purchase receipts, and adjustments appear here.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedMovements.map((m) => (
                    <tr key={m._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-slate-800">{new Date(m.createdAt).toLocaleDateString('en-IN')}</p>
                        <p className="text-[11px] text-slate-500">{new Date(m.createdAt).toLocaleTimeString()}</p>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{m.product?.name || 'Item'}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{m.variant?.sku}</p>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                          {m.type?.replace('_', ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-bold">
                        <span className={m.quantity > 0 ? 'text-emerald-700' : 'text-rose-600'}>
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 font-mono">{m.balanceAfter}</td>

                      <td className="py-3.5 px-4 text-slate-600">
                        <p>{m.reason}</p>
                        {m.refNumber && <p className="text-[11px] text-slate-400 font-mono">{m.refNumber}</p>}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center space-x-1.5">
                          {can('inventory:edit') && (
                            <button
                              type="button"
                              aria-label={`Edit movement for ${m.product?.name || 'item'}`}
                              onClick={() => openEditMovementModal(m)}
                              title="Edit Movement"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          {can('inventory:delete') && (
                            <button
                              type="button"
                              aria-label={`Delete movement for ${m.product?.name || 'item'}`}
                              onClick={() => setDeleteMovementItem(m)}
                              title="Delete Movement"
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 border border-rose-200 transition-colors cursor-pointer"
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
            safePage={movSafePage}
            totalPages={movTotalPages}
            totalItems={filteredMovements.length}
            rowsPerPage={movRowsPerPage}
            onPageChange={setMovPage}
            onRowsPerPageChange={(n) => { setMovRowsPerPage(n); setMovPage(1); }}
            selectId="inventory-mov-rows-per-page"
          />
        </div>
      )}

      {/* Edit Stock Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Stock Record</h3>
                <p className="text-xs text-slate-500">
                  {editItem.variant?.product?.name} ({editItem.variant?.sku})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close edit stock modal"
                onClick={() => setEditItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} noValidate className="space-y-4 mt-4 text-xs">
              {warehouses.length > 1 && (
                <div>
                  <label htmlFor="edit-stock-warehouse" className="block font-medium text-slate-700 mb-1">Warehouse</label>
                  <select
                    id="edit-stock-warehouse"
                    name="warehouseId"
                    value={editForm.warehouseId}
                    onChange={(e) => setEditForm({ ...editForm, warehouseId: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {warehouses.map((w) => (
                      <option key={w._id} value={w._id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="edit-stock-qty" className="block font-medium text-slate-700 mb-1">Available Quantity (Bottles) *</label>
                <input
                  id="edit-stock-qty"
                  name="quantity"
                  type="number"
                  autoComplete="off"
                  required
                  min="0"
                  placeholder="0"
                  value={editForm.quantity}
                  onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-stock-batch" className="block font-medium text-slate-700 mb-1">Batch Number</label>
                  <input
                    id="edit-stock-batch"
                    name="batchNo"
                    type="text"
                    autoComplete="off"
                    value={editForm.batchNo}
                    onChange={(e) => setEditForm({ ...editForm, batchNo: e.target.value })}
                    placeholder="e.g. BATCH-2026-A"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="edit-stock-expiry" className="block font-medium text-slate-700 mb-1">Expiry Date</label>
                  <input
                    id="edit-stock-expiry"
                    name="expiryDate"
                    type="date"
                    autoComplete="off"
                    value={editForm.expiryDate}
                    onChange={(e) => setEditForm({ ...editForm, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {editSaving ? 'Saving...' : 'Save Stock Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Stock Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteItem)}
        title="Delete Stock Record?"
        subtitle="Remove this warehouse batch record and deduct its balance from product total."
        message={deleteItem ? `${deleteItem.variant?.product?.name || 'Item'} (${deleteItem.variant?.sku || ''})` : ''}
        details={deleteItem ? [
          `Location: ${deleteItem.warehouse?.name || 'Main Warehouse'}`,
          `Quantity: ${deleteItem.quantity} bottles`,
          `Batch: ${deleteItem.batchNo || 'Default'}`,
        ] : []}
        confirmLabel="Confirm Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteItem(null)}
      />

      {/* Stock Adjustment Modal */}
      {showAdjustModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-blue-600" />
                <span>Record Stock Adjustment</span>
              </h3>
              <button
                type="button"
                aria-label="Close adjustment modal"
                onClick={() => setShowAdjustModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} noValidate className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="adjust-warehouse-id" className="block font-medium text-slate-700 mb-1">Warehouse Location *</label>
                <select
                  id="adjust-warehouse-id"
                  name="warehouseId"
                  required
                  value={adjData.warehouseId}
                  onChange={(e) => setAdjData({ ...adjData, warehouseId: e.target.value, levelId: '', variantId: '', batchNo: '' })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">Select Warehouse</option>
                  {warehouses.map((w) => (
                    <option key={w._id} value={w._id}>{w.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="adjust-variant-id" className="block font-medium text-slate-700 mb-1">Product Variant / Stock Batch *</label>
                <select
                  id="adjust-variant-id"
                  name="levelId"
                  required
                  value={adjData.levelId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith('variant:')) {
                      const vid = val.slice('variant:'.length);
                      setAdjData({
                        ...adjData,
                        levelId: val,
                        variantId: vid,
                        batchNo: '',
                      });
                    } else {
                      const lvl = adjustableLevels.find((l) => l._id === val);
                      setAdjData({
                        ...adjData,
                        levelId: val,
                        variantId: lvl?.variant?._id || '',
                        batchNo: lvl?.batchNo || '',
                      });
                    }
                  }}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">Select Variant to Adjust</option>
                  {adjustableLevels.length > 0 && (
                    <optgroup label="Existing Warehouse Stock Batches">
                      {adjustableLevels.map((lvl) => (
                        <option key={lvl._id} value={lvl._id}>
                          {lvl.variant?.product?.name} ({lvl.variant?.sku}) {lvl.batchNo ? `[${lvl.batchNo}]` : ''} — Stock: {lvl.quantity}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {allVariants.length > 0 && (
                    <optgroup label="All Catalog Fragrances (Add / New Batch)">
                      {allVariants.map((v) => (
                        <option key={`variant:${v._id}`} value={`variant:${v._id}`}>
                          {v.displayName} — Total Stock: {v.currentStock ?? 0}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="adjust-batch" className="block font-medium text-slate-700 mb-1">Batch Number (Optional)</label>
                <input
                  id="adjust-batch"
                  name="batchNo"
                  type="text"
                  autoComplete="off"
                  value={adjData.batchNo}
                  onChange={(e) => setAdjData({ ...adjData, batchNo: e.target.value })}
                  placeholder="e.g. BATCH-2026-01 (leave blank for default)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="adjust-type" className="block font-medium text-slate-700 mb-1">Adjustment Type *</label>
                  <select
                    id="adjust-type"
                    name="type"
                    value={adjData.type}
                    onChange={(e) => setAdjData({ ...adjData, type: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="damaged">Damaged Bottle</option>
                    <option value="leaked">Leaked Fragrance</option>
                    <option value="lost">Lost / Missing</option>
                    <option value="expired">Expired Tester/Stock</option>
                    <option value="adjustment_in">Correction (Stock In +)</option>
                    <option value="adjustment_out">Correction (Stock Out -)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="adjust-quantity" className="block font-medium text-slate-700 mb-1">Quantity *</label>
                  <input
                    id="adjust-quantity"
                    name="quantity"
                    type="number"
                    autoComplete="off"
                    required
                    min="1"
                    placeholder="0"
                    value={adjData.quantity}
                    onChange={(e) => setAdjData({ ...adjData, quantity: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adjust-reason" className="block font-medium text-slate-700 mb-1">Reason / Notes *</label>
                <textarea
                  id="adjust-reason"
                  name="reason"
                  required
                  rows="2"
                  value={adjData.reason}
                  onChange={(e) => setAdjData({ ...adjData, reason: e.target.value })}
                  placeholder="Details of audit or breakage..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjSaving}
                  className="px-5 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {adjSaving ? 'Saving...' : 'Confirm Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Movement Modal */}
      {editMovementItem && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Movement Record</h3>
                <p className="text-xs text-slate-500">{editMovementItem.product?.name} ({editMovementItem.variant?.sku})</p>
              </div>
              <button
                type="button"
                aria-label="Close edit movement modal"
                onClick={() => setEditMovementItem(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditMovementSubmit} noValidate className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-mov-type" className="block font-medium text-slate-700 mb-1">Movement Type</label>
                  <select
                    id="edit-mov-type"
                    name="type"
                    value={editMovementForm.type}
                    onChange={(e) => setEditMovementForm({ ...editMovementForm, type: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="opening">Opening Stock</option>
                    <option value="purchase_receipt">Purchase Receipt</option>
                    <option value="purchase_return">Purchase Return</option>
                    <option value="sale">Sale</option>
                    <option value="sale_return">Customer Return</option>
                    <option value="adjustment_in">Adjustment In</option>
                    <option value="adjustment_out">Adjustment Out</option>
                    <option value="damaged">Damaged</option>
                    <option value="leaked">Leaked</option>
                    <option value="lost">Lost</option>
                    <option value="expired">Expired</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-mov-batch" className="block font-medium text-slate-700 mb-1">Batch Number</label>
                  <input
                    id="edit-mov-batch"
                    name="batchNo"
                    type="text"
                    autoComplete="off"
                    value={editMovementForm.batchNo}
                    onChange={(e) => setEditMovementForm({ ...editMovementForm, batchNo: e.target.value })}
                    placeholder="e.g. BATCH-2026-A"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-mov-reason" className="block font-medium text-slate-700 mb-1">Reason / Notes *</label>
                <textarea
                  id="edit-mov-reason"
                  name="reason"
                  rows="3"
                  required
                  value={editMovementForm.reason}
                  onChange={(e) => setEditMovementForm({ ...editMovementForm, reason: e.target.value })}
                  placeholder="Audit reason or notes..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditMovementItem(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editMovementSaving}
                  className="px-4 py-2 rounded-xl font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
                >
                  {editMovementSaving ? 'Saving...' : 'Save Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Movement Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteMovementItem)}
        title="Delete Movement Record?"
        subtitle="Deleting this ledger entry reverses its stock impact on the warehouse batch."
        message={deleteMovementItem ? `${deleteMovementItem.product?.name || 'Item'} (${deleteMovementItem.variant?.sku || ''})` : ''}
        details={deleteMovementItem ? [
          `Type: ${deleteMovementItem.type?.replace('_', ' ')}`,
          `Quantity Change: ${deleteMovementItem.quantity > 0 ? `+${deleteMovementItem.quantity}` : deleteMovementItem.quantity} units`,
          `Reason: ${deleteMovementItem.reason || 'None'}`,
        ] : []}
        confirmLabel="Confirm Delete"
        loading={deleteMovementLoading}
        onConfirm={handleDeleteMovementConfirm}
        onCancel={() => setDeleteMovementItem(null)}
      />
    </div>
  );
}
