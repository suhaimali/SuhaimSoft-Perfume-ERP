import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/useAuth';
import AppLayout from './layouts/AppLayout';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Billing from './pages/Billing';
import Products from './pages/Products';
import Catalog from './pages/Catalog';
import Inventory from './pages/Inventory';
import Purchases from './pages/Purchases';
import Sales from './pages/Sales';
import Customers from './pages/Customers';
import Suppliers from './pages/Suppliers';
import Payments from './pages/Payments';
import Expenses from './pages/Expenses';
import Employees from './pages/Employees';
import Offers from './pages/Offers';
import Reports from './pages/Reports';
import Users from './pages/Users';
import NotFound from './pages/NotFound';

function AccessDenied() {
  const navigate = useNavigate();
  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md w-full text-center shadow-xs space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-500">
          Your current role does not have permission to view this module.
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Go Back</span>
        </button>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, permission }) {
  const { user, loading, can } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center space-y-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500 tracking-wide">Loading SuhaimSoft ERP...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (permission && !can(permission)) {
    return <AccessDenied />;
  }

  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastContainer
        position="top-right"
        autoClose={2500}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss={false}
        draggable
        pauseOnHover
        limit={3}
        theme="light"
        style={{ zIndex: 99999 }}
      />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<ProtectedRoute permission="dashboard:view"><Dashboard /></ProtectedRoute>} />
            <Route path="/billing" element={<ProtectedRoute permission="sales:create"><Billing /></ProtectedRoute>} />
            <Route path="/pos" element={<Navigate to="/billing" replace />} />
            <Route path="/products" element={<ProtectedRoute permission="products:view"><Products /></ProtectedRoute>} />
            <Route path="/catalog" element={<ProtectedRoute permission="catalog:view"><Catalog /></ProtectedRoute>} />
            <Route path="/inventory" element={<ProtectedRoute permission="inventory:view"><Inventory /></ProtectedRoute>} />
            <Route path="/purchases" element={<ProtectedRoute permission="purchases:view"><Purchases /></ProtectedRoute>} />
            <Route path="/sales" element={<ProtectedRoute permission="sales:view"><Sales /></ProtectedRoute>} />
            <Route path="/customers" element={<ProtectedRoute permission="customers:view"><Customers /></ProtectedRoute>} />
            <Route path="/suppliers" element={<ProtectedRoute permission="suppliers:view"><Suppliers /></ProtectedRoute>} />
            <Route path="/payments" element={<ProtectedRoute permission="payments:view"><Payments /></ProtectedRoute>} />
            <Route path="/expenses" element={<ProtectedRoute permission="expenses:view"><Expenses /></ProtectedRoute>} />
            <Route path="/employees" element={<ProtectedRoute permission="employees:view"><Employees /></ProtectedRoute>} />
            <Route path="/offers" element={<ProtectedRoute permission="offers:view"><Offers /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute permission="reports:view"><Reports /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute permission="users:view"><Users /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
