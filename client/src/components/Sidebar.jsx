import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Layers,
  Boxes,
  ShoppingCart,
  Receipt,
  Users,
  Truck,
  CreditCard,
  DollarSign,
  UserCheck,
  Tag,
  BarChart3,
  ShieldCheck,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/useAuth';

export default function Sidebar({ mobileOpen, setMobileOpen }) {
  const { user, can, logout } = useAuth();

  const navSections = [
    {
      title: 'SALES & RETAIL',
      items: [
        { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, perm: 'dashboard:view' },
        { label: 'Quick Billing', path: '/billing', icon: Receipt, perm: 'sales:create' },
        { label: 'Sales & Invoices', path: '/sales', icon: Receipt, perm: 'sales:view' },
        { label: 'Customers', path: '/customers', icon: Users, perm: 'customers:view' },
      ],
    },
    {
      title: 'FRAGRANCE CATALOG',
      items: [
        { label: 'Products & SKUs', path: '/products', icon: Package, perm: 'products:view' },
        { label: 'Brands & Families', path: '/catalog', icon: Layers, perm: 'catalog:view' },
        { label: 'Inventory & Stock', path: '/inventory', icon: Boxes, perm: 'inventory:view' },
        { label: 'Purchases (PO)', path: '/purchases', icon: ShoppingCart, perm: 'purchases:view' },
      ],
    },
    {
      title: 'FINANCE & TREASURY',
      items: [
        { label: 'Suppliers (Vendors)', path: '/suppliers', icon: Truck, perm: 'suppliers:view' },
        { label: 'Payments & Ledgers', path: '/payments', icon: CreditCard, perm: 'payments:view' },
        { label: 'Operating Expenses', path: '/expenses', icon: DollarSign, perm: 'expenses:view' },
        { label: 'Executive Reports', path: '/reports', icon: BarChart3, perm: 'reports:view' },
      ],
    },
    {
      title: 'STAFF & ADMINISTRATION',
      items: [
        { label: 'Employee & Payroll', path: '/employees', icon: UserCheck, perm: 'employees:view' },
        { label: 'Offers & Coupons', path: '/offers', icon: Tag, perm: 'offers:view' },
        { label: 'Access & Users', path: '/users', icon: ShieldCheck, perm: 'users:view' },
      ],
    },
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-60 flex flex-col bg-white border-r border-slate-200 transition-transform duration-300 ease-in-out lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <img src="/favicon.png" alt="SuhaimSoft" className="w-8 h-8 rounded-lg flex-shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-sm tracking-tight text-slate-900 font-sans truncate">
                SuhaimSoft
              </h1>
              <p className="text-[10px] font-medium text-slate-400 truncate">
                Perfume ERP
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation sidebar"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation List — compact spacing so all items fit cleanly without bottom clipping */}
        <nav className="flex-1 px-2.5 py-2 space-y-2 overflow-y-auto">
          {navSections.map((section) => {
            const filteredItems = section.items.filter((item) => !item.perm || can(item.perm));
            if (filteredItems.length === 0) return null;

            return (
              <div key={section.title} className="space-y-0.5">
                <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold tracking-wider uppercase text-slate-400">
                  {section.title}
                </div>
                {filteredItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${isActive
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'
                              }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* User Profile & Logout */}
        <div className="p-2.5 border-t border-slate-100 shrink-0 bg-white">
          <div className="flex items-center justify-between px-2 py-1 rounded-lg">
            <div className="flex items-center space-x-2 min-w-0">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 bg-slate-200 text-slate-700">
                {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate text-slate-800">{user?.name || 'User'}</p>
                <p className="text-[10px] text-slate-400 truncate">
                  {user?.role?.name || (user?.isMasterAdmin ? 'Administrator' : 'Staff')}
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Sign out of account"
              onClick={logout}
              title="Sign Out"
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
