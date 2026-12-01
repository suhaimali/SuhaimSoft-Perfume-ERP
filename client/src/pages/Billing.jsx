import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  User,
  UserPlus,
  Receipt,
  RotateCcw,
  X,
  Loader2,
  Banknote,
  QrCode,
  Building,
  ShoppingBag,
  ArrowRight,
  Pencil,
  Tag,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import InvoiceViewerModal from '../components/InvoiceViewerModal';

const PerfumeIcon = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M10 2h4v3h-4z" />
    <path d="M12 5v3" />
    <rect x="6" y="8" width="12" height="13" rx="3" />
    <circle cx="12" cy="14" r="2.5" />
    <path d="M10 14h4" />
  </svg>
);

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function resolveVariantPrice(variant, customer) {
  if (customer?.type === 'wholesale' && variant.wholesalePrice != null && variant.wholesalePrice > 0) {
    return Number(variant.wholesalePrice);
  }
  if (variant.discountPrice != null && variant.discountPrice > 0) {
    return Number(variant.discountPrice);
  }
  return Number(variant.retailPrice) || 0;
}

export default function Billing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const editSaleId = searchParams.get('editSaleId');
  const queryCustomerId = searchParams.get('customerId');

  const [catalogVariants, setCatalogVariants] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [itemSearchText, setItemSearchText] = useState('');
  const [selectedVariantId, setSelectedVariantId] = useState('');

  const [cart, setCart] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [discountAmount, setDiscountAmount] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [amountPaid, setAmountPaid] = useState('');

  const [loading, setLoading] = useState(false);
  const [editingSale, setEditingSale] = useState(null);
  const [fetchingEditSale, setFetchingEditSale] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewingInvoice, setViewingInvoice] = useState(null);


  // Quick Add Customer modal
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  // Edit Line Item modal state
  const [editingItem, setEditingItem] = useState(null);
  const [editRate, setEditRate] = useState('');
  const [editQty, setEditQty] = useState('');

  const searchInputRef = useRef(null);

  const loadCatalog = useCallback(async (query = '') => {
    setCatalogLoading(true);
    try {
      const res = await api.get(`/products/search?q=${encodeURIComponent(query)}`);
      setCatalogVariants(res.data.data.variants || []);
    } catch {
      toast.error('Failed to load fragrance catalog');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    try {
      const res = await api.get('/customers?limit=200');
      setCustomers(res.data.data.items || []);
    } catch {
      // user may lack customers:view
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function fetchInitialCustomers() {
      try {
        const res = await api.get('/customers?limit=200', { signal: controller.signal });
        if (active) setCustomers(res.data.data.items || []);
      } catch {
        // user may lack customers:view or request aborted
      }
    }
    fetchInitialCustomers();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Debounced live server search across full DB catalog
  useEffect(() => {
    const timer = setTimeout(() => {
      loadCatalog(itemSearchText.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [itemSearchText, loadCatalog]);

  // Load Sale for editing if editSaleId query param is provided
  useEffect(() => {
    if (!editSaleId) return;
    let active = true;
    async function fetchSaleDetails() {
      setFetchingEditSale(true);
      try {
        const res = await api.get(`/sales/${editSaleId}`);
        const sale = res.data?.data?.sale;
        if (!active || !sale) return;

        setEditingSale(sale);
        const mappedItems = (sale.items || []).map((item) => {
          const v = item.variant;
          const p = item.product;
          return {
            variantId: v?._id || item.variant,
            productId: p?._id || item.product,
            name: p?.name || v?.name || 'Fragrance Product',
            sku: v?.sku || item.sku || '',
            concentration: v?.concentration || '',
            bottleSize: v?.bottleSize || '',
            unitPrice: Number(item.unitPrice) || 0,
            quantity: Number(item.quantity) || 1,
            taxRate: item.taxRate || 0,
            taxInclusive: item.taxInclusive !== false,
            currentStock: (v?.currentStock || 0) + (Number(item.quantity) || 0),
            priceEdited: true,
          };
        });

        setCart(mappedItems);
        if (sale.customer) {
          setSelectedCustomer(sale.customer);
        }
        setDiscountAmount(sale.cartDiscount ? String(sale.cartDiscount) : '');
        setCouponCode(sale.couponCode || '');
        setNotes(sale.notes || '');

        if (sale.payments && sale.payments.length > 0) {
          setPaymentMethod(sale.payments[0].method || 'cash');
          setPaymentReference(sale.payments[0].reference || '');
          setAmountPaid(String(sale.paidAmount ?? sale.payments[0].amount ?? ''));
        } else {
          setAmountPaid(String(sale.paidAmount ?? ''));
        }
        toast.info(`Loaded Tax Invoice ${sale.invoiceNo} into Quick Billing Editor`);
      } catch (err) {
        toast.error(err.response?.data?.error?.message || 'Could not load invoice for editing');
      } finally {
        if (active) setFetchingEditSale(false);
      }
    }
    fetchSaleDetails();
    return () => {
      active = false;
    };
  }, [editSaleId]);

  // Auto-select customer if customerId query param is provided
  useEffect(() => {
    if (!queryCustomerId || customers.length === 0) return;
    const match = customers.find((c) => c._id === queryCustomerId);
    if (!match) return;
    const timer = setTimeout(() => {
      setSelectedCustomer(match);
      toast.info(`Customer set to ${match.name}`);
    }, 0);
    return () => clearTimeout(timer);
  }, [queryCustomerId, customers]);

  const handleCustomerChange = (customerId) => {
    const c = customers.find((item) => item._id === customerId) || null;
    setSelectedCustomer(c);
    setFormError('');
    // Update default item prices for wholesale vs retail customer
    if (cart.length > 0) {
      setCart((prev) =>
        prev.map((item) => {
          if (item.priceEdited) return item;
          const v = catalogVariants.find((cv) => cv._id === item.variantId);
          if (!v) return item;
          return { ...item, unitPrice: resolveVariantPrice(v, c) };
        })
      );
    }
  };

  const handleAddItem = (variant) => {
    if (!variant) return;
    setFormError('');

    if ((variant.currentStock || 0) <= 0) {
      toast.error(`"${variant.product?.name || variant.name}" is out of stock.`);
      return;
    }

    const existing = cart.find((item) => item.variantId === variant._id);
    if (existing && existing.quantity >= variant.currentStock) {
      toast.warning(`Maximum available stock reached (${variant.currentStock} bottles)`);
      return;
    }

    setCart((prev) => {
      const found = prev.find((item) => item.variantId === variant._id);
      if (found) {
        if (found.quantity >= variant.currentStock) return prev;
        return prev.map((item) =>
          item.variantId === variant._id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          variantId: variant._id,
          sku: variant.sku,
          name: variant.product?.name || 'Fragrance',
          brand: variant.product?.brand?.name || 'Maison',
          spec: variant.name || `${variant.sizeMl}ml ${variant.concentration || 'EDP'}`,
          unitPrice: resolveVariantPrice(variant, selectedCustomer),
          currentStock: variant.currentStock,
          taxRate: Number(variant.taxRate) || 0,
          taxInclusive: variant.taxInclusive ?? true,
          priceEdited: false,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (variantId, delta) => {
    setFormError('');
    const current = cart.find((item) => item.variantId === variantId);
    if (!current) return;

    const nextQty = current.quantity + delta;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.variantId !== variantId));
      return;
    }
    if (nextQty > current.currentStock) {
      toast.warning(`Only ${current.currentStock} bottles available in stock`);
      return;
    }

    setCart((prev) =>
      prev.map((item) => (item.variantId === variantId ? { ...item, quantity: nextQty } : item))
    );
  };

  const removeItem = (variantId) => {
    setFormError('');
    setCart((prev) => prev.filter((item) => item.variantId !== variantId));
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditRate(String(item.unitPrice));
    setEditQty(String(item.quantity));
  };

  const saveEditedItem = (e) => {
    if (e) e.preventDefault();
    if (!editingItem) return;

    const rate = Number(editRate);
    const qty = Number(editQty);
    if (!Number.isFinite(rate) || rate < 0) {
      toast.error('Unit rate must be 0 or greater.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      toast.error('Quantity must be a whole number of at least 1.');
      return;
    }
    if (qty > editingItem.currentStock) {
      toast.warning(`Only ${editingItem.currentStock} bottles available in stock.`);
      return;
    }

    setCart((prev) =>
      prev.map((item) =>
        item.variantId === editingItem.variantId
          ? { ...item, unitPrice: round2(rate), quantity: qty, priceEdited: true }
          : item
      )
    );
    setEditingItem(null);
  };

  const clearBill = () => {
    setCart([]);
    setSelectedCustomer(null);
    setDiscountAmount('');
    setCouponCode('');
    setAmountPaid('');
    setPaymentReference('');
    setNotes('');
    setFormError('');
    if (editingSale) {
      setEditingSale(null);
      setSearchParams({});
    }
  };

  // Calculations mirroring backend saleService.js
  const subtotal = round2(cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0));
  const rawDiscount = Math.max(0, Number(discountAmount) || 0);
  const discount = round2(Math.min(subtotal, rawDiscount));
  const taxExclusiveAddon = round2(
    cart.reduce((acc, item) => {
      if (!item.taxInclusive && item.taxRate > 0) {
        return acc + item.unitPrice * item.quantity * (item.taxRate / 100);
      }
      return acc;
    }, 0)
  );
  const preliminaryTotal = Math.max(0, round2(subtotal - discount + taxExclusiveAddon));
  const grandTotal = Math.round(preliminaryTotal);

  const parsedTendered = amountPaid === '' ? grandTotal : Math.max(0, Number(amountPaid) || 0);
  const effectivePaid = round2(parsedTendered);
  const changeDue = round2(Math.max(0, effectivePaid - grandTotal));
  const balanceDue = round2(Math.max(0, grandTotal - effectivePaid));
  const totalBottles = cart.reduce((acc, item) => acc + item.quantity, 0);

  const handleCheckout = async () => {
    setFormError('');

    if (cart.length === 0) {
      const msg = 'Please add at least one fragrance to generate a tax invoice.';
      setFormError(msg);
      toast.error(msg);
      searchInputRef.current?.focus();
      return;
    }

    if (rawDiscount < 0 || rawDiscount > subtotal) {
      const msg = `Discount cannot exceed subtotal (₹${subtotal.toLocaleString('en-IN')}).`;
      setFormError(msg);
      toast.error(msg);
      return;
    }

    if (amountPaid !== '' && (Number.isNaN(Number(amountPaid)) || Number(amountPaid) < 0)) {
      const msg = 'Amount tendered cannot be negative.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    if (balanceDue > 0 && !selectedCustomer) {
      const msg = 'Partial or credit sale with Balance Due requires selecting a registered customer.';
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    try {
      const payload = {
        customerId: selectedCustomer?._id || undefined,
        priceType: selectedCustomer?.type === 'wholesale' ? 'wholesale' : 'retail',
        items: cart.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
        cartDiscount: discount,
        couponCode: couponCode.trim() ? couponCode.trim().toUpperCase() : undefined,
        payments:
          effectivePaid > 0
            ? [
                {
                  method: paymentMethod,
                  amount: effectivePaid,
                  reference: paymentReference.trim() || '',
                },
              ]
            : [],
        notes: notes.trim() || undefined,
      };

      if (editingSale) {
        const res = await api.put(`/sales/${editingSale._id}`, payload);
        const updatedSale = res.data.data.sale;
        toast.success(`Invoice ${updatedSale.invoiceNo} successfully updated & saved!`);

        setViewingInvoice(updatedSale);
        setEditingSale(null);
        setSearchParams({});
        clearBill();

        await Promise.all([loadCatalog(itemSearchText.trim()), loadCustomers()]);
      } else {
        const res = await api.post('/sales/pos', payload);
        const sale = res.data.data.sale;
        toast.success(`Invoice ${sale.invoiceNo} generated & stock updated`);

        setViewingInvoice(sale);
        clearBill();

        // Immediately refresh stock & customer balances from database
        await Promise.all([loadCatalog(itemSearchText.trim()), loadCustomers()]);
      }
    } catch (err) {
      const errMsg = err.response?.data?.error?.message || 'Failed to complete billing.';
      setFormError(errMsg);
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    const name = newCustName.trim();
    const phone = newCustPhone.trim();
    if (!name) {
      toast.error('Customer full name is required.');
      return;
    }
    if (!phone || phone.replace(/\D/g, '').length < 7) {
      toast.error('Please enter a valid mobile number (at least 7 digits).');
      return;
    }
    setCreatingCustomer(true);
    try {
      const res = await api.post('/customers', {
        name,
        phone,
        type: 'retail',
      });
      const created = res.data.data.customer;
      setCustomers((prev) => [created, ...prev]);
      setSelectedCustomer(created);
      setShowAddCustomerModal(false);
      setNewCustName('');
      setNewCustPhone('');
      toast.success(`Customer ${created.name} registered`);
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to add customer');
    } finally {
      setCreatingCustomer(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
            <PerfumeIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                Quick Billing &amp; Invoicing
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                RETAIL COUNTER
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              Official counter checkout &bull; Instant DB stock update &amp; tax invoice PDF
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-2 shrink-0">
          <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Counter 1</span>
          </div>

          {cart.length > 0 && (
            <button
              type="button"
              onClick={clearBill}
              className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Edit Mode Notification Banner */}
      {fetchingEditSale && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl flex items-center space-x-2 text-xs font-semibold text-blue-700">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Loading tax invoice data into editor...</span>
        </div>
      )}

      {editingSale && (
        <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700 shrink-0">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-amber-900">
                  Editing Tax Invoice:
                </span>
                <span className="font-mono font-bold text-xs bg-amber-100 px-2 py-0.5 rounded border border-amber-300 text-amber-950">
                  {editingSale.invoiceNo}
                </span>
              </div>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Modify line items, quantities, customer, discounts, or payments. Re-saving recalculates fiscal totals and stock automatically.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingSale(null);
                setSearchParams({});
                clearBill();
                toast.info('Exited invoice edit mode');
              }}
              className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            >
              Cancel Edit
            </button>
            <button
              type="button"
              onClick={() => navigate('/sales')}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors shadow-xs"
            >
              Back to Sales Register
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Column: Customer, Payment Mode, Search, Cart */}
        <div className="xl:col-span-8 flex flex-col gap-4 min-w-0">
          {/* Customer & Payment Mode Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-center">
              <div className="md:col-span-5">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="billing-customer-select"
                    className="text-xs font-bold text-slate-700 flex items-center space-x-1.5 cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 text-blue-600" />
                    <span>Customer Profile</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowAddCustomerModal(true)}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center space-x-1 cursor-pointer"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>+ New Customer</span>
                  </button>
                </div>
                <select
                  id="billing-customer-select"
                  name="customerId"
                  value={selectedCustomer?._id || ''}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600 transition-colors cursor-pointer"
                >
                  <option value="">Walk-in Customer (Standard Sale)</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''} {c.type === 'wholesale' ? '[Wholesale]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-7">
                <span className="text-xs font-bold text-slate-700 block mb-1.5">Payment Method</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    {
                      id: 'cash',
                      label: 'Cash',
                      icon: Banknote,
                      activeClass: 'bg-emerald-500 text-white border-emerald-600 shadow-sm',
                      inactiveClass: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
                    },
                    {
                      id: 'card',
                      label: 'Card',
                      icon: CreditCard,
                      activeClass: 'bg-indigo-600 text-white border-indigo-700 shadow-sm',
                      inactiveClass: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100',
                    },
                    {
                      id: 'upi',
                      label: 'UPI / QR',
                      icon: QrCode,
                      activeClass: 'bg-amber-500 text-white border-amber-600 shadow-sm',
                      inactiveClass: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
                    },
                    {
                      id: 'bank',
                      label: 'Bank',
                      icon: Building,
                      activeClass: 'bg-sky-600 text-white border-sky-700 shadow-sm',
                      inactiveClass: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
                    },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
                          active ? m.activeClass : m.inactiveClass
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Fragrance Search & Quick Add */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  ref={searchInputRef}
                  id="billing-search-input"
                  name="searchFragrance"
                  type="text"
                  autoComplete="off"
                  aria-label="Search fragrance by name, brand, or SKU"
                  value={itemSearchText}
                  onChange={(e) => setItemSearchText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const firstAvailable = catalogVariants.find((v) => v.currentStock > 0);
                      if (firstAvailable) {
                        handleAddItem(firstAvailable);
                        setItemSearchText('');
                      } else if (catalogVariants.length > 0) {
                        toast.error('Matching fragrance is out of stock');
                      }
                    }
                  }}
                  placeholder="Search perfume by name, brand, barcode, or SKU..."
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 transition-colors"
                />
                {itemSearchText && (
                  <button
                    type="button"
                    aria-label="Clear fragrance search"
                    onClick={() => setItemSearchText('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="w-full sm:w-64 lg:w-72 shrink-0">
                <select
                  id="billing-add-fragrance-select"
                  name="variantId"
                  aria-label="Select Fragrance to Add"
                  value={selectedVariantId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (id) {
                      const v = catalogVariants.find((item) => item._id === id);
                      if (v) handleAddItem(v);
                      setSelectedVariantId('');
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600 transition-colors cursor-pointer"
                >
                  <option value="">
                    {catalogLoading
                      ? 'Searching catalog...'
                      : `Select Fragrance (${catalogVariants.length} matches)...`}
                  </option>
                  {catalogVariants.map((v) => {
                    const isOut = (v.currentStock || 0) <= 0;
                    const price = resolveVariantPrice(v, selectedCustomer);
                    return (
                      <option key={v._id} value={v._id} disabled={isOut}>
                        {v.product?.name || v.name} — {v.name || `${v.sizeMl}ml`} (₹
                        {price.toLocaleString('en-IN')}){' '}
                        {isOut ? '[OUT OF STOCK]' : `[Stock: ${v.currentStock}]`}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {/* Quick Add Row (Horizontal scroll, zero height bloat) */}
            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 text-xs overflow-x-auto pb-1 flex-nowrap scrollbar-none">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center space-x-1 mr-1">
                <Plus className="w-3 h-3 text-blue-600" />
                <span>Quick Add:</span>
              </span>
              {catalogVariants.filter((v) => v.currentStock > 0).length === 0 ? (
                <span className="text-[11px] text-slate-400 shrink-0">
                  {catalogLoading ? 'Loading stock...' : 'No in-stock fragrances match'}
                </span>
              ) : (
                catalogVariants
                  .filter((v) => v.currentStock > 0)
                  .slice(0, 8)
                  .map((v) => {
                    const price = resolveVariantPrice(v, selectedCustomer);
                    return (
                      <button
                        key={v._id}
                        type="button"
                        onClick={() => handleAddItem(v)}
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <PerfumeIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{v.product?.name || v.name}</span>
                        <span className="text-slate-400 font-normal">({v.sizeMl ? `${v.sizeMl}ml` : v.name})</span>
                        <span className="font-bold text-blue-600 font-mono">₹{price.toLocaleString('en-IN')}</span>
                      </button>
                    );
                  })
              )}
            </div>
          </div>

          {/* Billing Line Items Table */}
          <div className="flex-1 flex flex-col bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                  Billing Line Items
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
                  {cart.length} {cart.length === 1 ? 'Item' : 'Items'} &bull; {totalBottles}{' '}
                  {totalBottles === 1 ? 'Bottle' : 'Bottles'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">Live Stock Validated</span>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/60 flex items-center justify-center text-blue-600">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-bold text-sm text-slate-800">Your billing cart is empty</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    Search, scan a barcode, or click any quick-add perfume above to add bottles to the tax invoice.
                  </p>
                </div>
                {catalogVariants.filter((v) => v.currentStock > 0).length > 0 && (
                  <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2">
                    {catalogVariants
                      .filter((v) => v.currentStock > 0)
                      .slice(0, 6)
                      .map((v) => {
                        const price = resolveVariantPrice(v, selectedCustomer);
                        return (
                          <button
                            key={v._id}
                            type="button"
                            onClick={() => handleAddItem(v)}
                            className="p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">{v.product?.name || v.name}</p>
                              <p className="text-[10px] text-slate-500">
                                {v.sizeMl}ml {v.concentration} &bull; {v.currentStock} left
                              </p>
                            </div>
                            <span className="text-xs font-extrabold text-blue-600 font-mono shrink-0">
                              ₹{price.toLocaleString('en-IN')}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto flex-1">
                <table aria-label="Billing Line Items Table" className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px] tracking-wider bg-white">
                      <th scope="col" className="py-2.5 px-3 w-12 text-center whitespace-nowrap">Sl</th>
                      <th scope="col" className="py-2.5 px-3">Fragrance Details</th>
                      <th scope="col" className="py-2.5 px-3 text-center whitespace-nowrap">In Stock</th>
                      <th scope="col" className="py-2.5 px-3 w-24 text-right whitespace-nowrap">Rate (₹)</th>
                      <th scope="col" className="py-2.5 px-3 w-28 text-center whitespace-nowrap">Qty</th>
                      <th scope="col" className="py-2.5 px-3 w-28 text-right whitespace-nowrap">Total (₹)</th>
                      <th scope="col" className="py-2.5 px-3 w-20 text-center whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cart.map((item, idx) => (
                      <tr key={item.variantId} className="hover:bg-blue-50/20 transition-colors">
                        <td className="py-3 px-3 text-center font-mono text-slate-400 font-bold whitespace-nowrap">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                              <PerfumeIcon className="w-4 h-4 text-blue-600" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center space-x-1.5 flex-wrap">
                                <p className="font-bold text-slate-900 leading-tight">{item.name}</p>
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-slate-100 text-slate-600">
                                  {item.brand}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                                {item.spec} &bull; <span className="font-mono text-slate-400">{item.sku}</span>
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center space-x-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>{item.currentStock} left</span>
                          </span>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-slate-900 font-mono">
                          ₹{item.unitPrice.toLocaleString('en-IN')}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() => updateQuantity(item.variantId, -1)}
                              className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-black text-slate-900 font-mono text-xs">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() => updateQuantity(item.variantId, 1)}
                              className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-black text-slate-900 font-mono text-sm whitespace-nowrap">
                          ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
                        </td>

                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center space-x-1">
                            <button
                              type="button"
                              aria-label={`Edit ${item.name} rate and quantity`}
                              onClick={() => openEditModal(item)}
                              title="Edit rate & quantity"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${item.name} from bill`}
                              onClick={() => removeItem(item.variantId)}
                              title="Remove item"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Settlement & Totals */}
        <div className="xl:col-span-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-blue-600" />
                <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">Invoice Settlement</h3>
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest font-mono">
                FISCAL
              </span>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-slate-500 font-medium">
                <span>Subtotal ({totalBottles} bottles):</span>
                <span className="font-bold text-slate-800 font-mono">₹{subtotal.toLocaleString('en-IN')}</span>
              </div>

              {taxExclusiveAddon > 0 && (
                <div className="flex items-center justify-between text-slate-500 font-medium">
                  <span>Additional Tax (GST):</span>
                  <span className="font-bold text-slate-800 font-mono">
                    +₹{taxExclusiveAddon.toLocaleString('en-IN')}
                  </span>
                </div>
              )}

              {/* Special Discount */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="billing-discount" className="text-xs font-bold text-slate-700">
                    Special Discount (₹):
                  </label>
                  <div className="flex items-center space-x-1">
                    {[100, 500, 1000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setDiscountAmount(String(amt))}
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-600 cursor-pointer"
                      >
                        -₹{amt}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="billing-discount"
                  name="discount"
                  autoComplete="off"
                  type="number"
                  min="0"
                  max={subtotal}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Optional Coupon Code */}
              <div>
                <label htmlFor="billing-coupon" className="text-[11px] font-semibold text-slate-600 flex items-center space-x-1 mb-1">
                  <Tag className="w-3 h-3 text-blue-600" />
                  <span>Promo / Coupon Code (Optional)</span>
                </label>
                <input
                  id="billing-coupon"
                  name="couponCode"
                  autoComplete="off"
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. ROYAL10"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold uppercase font-mono text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {discount > 0 && (
                <div className="flex items-center justify-between text-rose-600 text-xs font-bold">
                  <span>Discount Applied:</span>
                  <span className="font-mono">-₹{discount.toLocaleString('en-IN')}</span>
                </div>
              )}
            </div>

            {/* Grand Total Card */}
            <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200">
              <span className="text-[10px] font-bold uppercase tracking-widest text-blue-700 block mb-0.5">
                Net Payable Amount
              </span>
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-extrabold text-slate-900">GRAND TOTAL:</span>
                <span className="text-2xl font-black text-blue-600 tracking-tight font-mono">
                  ₹{grandTotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Amount Tendered, Change Cut & Balance Due */}
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="billing-amount-paid" className="text-xs font-bold text-slate-700">
                    Amount Tendered / Received:
                  </label>
                  <button
                    type="button"
                    onClick={() => setAmountPaid(String(grandTotal))}
                    className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Exact ₹{grandTotal.toLocaleString('en-IN')}
                  </button>
                </div>
                <input
                  id="billing-amount-paid"
                  name="amountPaid"
                  autoComplete="off"
                  type="number"
                  min="0"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder={`₹${grandTotal.toLocaleString('en-IN')}`}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-semibold text-slate-500 block">Change to Return</span>
                  <span
                    className={`font-mono font-black ${
                      changeDue > 0 ? 'text-emerald-600 text-sm' : 'text-slate-800'
                    }`}
                  >
                    ₹{changeDue.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] font-semibold text-slate-500 block">Balance Due</span>
                  <span
                    className={`font-mono font-black ${
                      balanceDue > 0 ? 'text-rose-600 text-sm' : 'text-slate-800'
                    }`}
                  >
                    ₹{balanceDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="billing-reference" className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Reference / Cheque No (Optional)
                </label>
                <input
                  id="billing-reference"
                  name="reference"
                  autoComplete="off"
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. TXN-9982, UPI Ref"
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="billing-notes" className="text-[11px] font-semibold text-slate-600 block mb-1">
                  Narration / Notes
                </label>
                <input
                  id="billing-notes"
                  name="notes"
                  autoComplete="off"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Remarks for customer receipt..."
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleCheckout}
              className={`w-full py-3 px-4 rounded-2xl text-sm font-extrabold flex items-center justify-center space-x-2 transition-all cursor-pointer shadow-md ${
                loading
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white active:scale-[0.98]'
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{editingSale ? 'Updating Tax Invoice...' : 'Generating Tax Invoice...'}</span>
                </>
              ) : (
                <>
                  <Receipt className="w-4 h-4" />
                  <span>{editingSale ? 'Update & Save Tax Invoice' : 'Generate & View Tax Invoice'}</span>
                  <ArrowRight className="w-4 h-4 opacity-80" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Add Customer Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 w-full max-w-sm shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Register New Customer</h3>
              <button
                type="button"
                aria-label="Close customer registration modal"
                onClick={() => {
                  setShowAddCustomerModal(false);
                  setNewCustName('');
                  setNewCustPhone('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} noValidate className="space-y-3">
              <div>
                <label htmlFor="billing-new-cust-name" className="text-xs font-semibold text-slate-700 block mb-1">
                  Full Name *
                </label>
                <input
                  id="billing-new-cust-name"
                  name="customerName"
                  autoComplete="name"
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Tariq Mansoor"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="billing-new-cust-phone" className="text-xs font-semibold text-slate-700 block mb-1">
                  Mobile Number *
                </label>
                <input
                  id="billing-new-cust-phone"
                  name="customerPhone"
                  autoComplete="tel"
                  type="tel"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="e.g. +91 98200 12345"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="pt-2 flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCustomerModal(false);
                    setNewCustName('');
                    setNewCustPhone('');
                  }}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingCustomer}
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  {creatingCustomer ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span>Save Customer</span>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Edit Line Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 w-full max-w-sm shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Edit Line Item</h3>
                <p className="text-xs text-slate-500">{editingItem.name}</p>
              </div>
              <button
                type="button"
                aria-label="Close edit item modal"
                onClick={() => setEditingItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveEditedItem} noValidate className="space-y-3">
              <div>
                <label htmlFor="billing-edit-rate" className="text-xs font-semibold text-slate-700 block mb-1">
                  Unit Rate (₹) *
                </label>
                <input
                  id="billing-edit-rate"
                  name="unitRate"
                  autoComplete="off"
                  type="number"
                  min="0"
                  step="any"
                  required
                  placeholder="0"
                  value={editRate}
                  onChange={(e) => setEditRate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="billing-edit-qty" className="text-xs font-semibold text-slate-700 block mb-1">
                  Quantity *
                </label>
                <input
                  id="billing-edit-qty"
                  name="quantity"
                  autoComplete="off"
                  type="number"
                  min="1"
                  max={editingItem.currentStock}
                  required
                  placeholder="1"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Available in stock: {editingItem.currentStock} bottles
                </span>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">New Line Total:</span>
                <span className="font-bold text-slate-900 font-mono text-sm">
                  ₹{((Number(editRate) || 0) * (Number(editQty) || 1)).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="pt-2 flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white cursor-pointer"
                >
                  Update Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invoice Viewer Modal */}
      {viewingInvoice && (
        <InvoiceViewerModal sale={viewingInvoice} onClose={() => setViewingInvoice(null)} />
      )}
    </div>
  );
}
