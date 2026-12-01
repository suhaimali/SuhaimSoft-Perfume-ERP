import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  UserCheck,
  Plus,
  X,
  DollarSign,
  History,
  Search,
  Edit2,
  Wallet,
  ArrowDownLeft,
  Trash2,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';

const DEPARTMENTS = [
  'Retail Sales',
  'Atelier & Blending',
  'Warehouse & Inventory',
  'Management',
];

function getTodayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentMonthLabel() {
  return new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
}

function buildSalaryReference(employeeCode) {
  return `SAL-${employeeCode || 'EMP'}-${new Date().getMonth() + 1}`;
}

function createInitialAddForm() {
  return {
    name: '',
    jobTitle: 'Sales Associate & Fragrance Advisor',
    department: 'Retail Sales',
    phone: '',
    email: '',
    salary: 25000,
    bankAccount: '',
    notes: '',
  };
}

function createInitialPayForm() {
  return {
    month: getCurrentMonthLabel(),
    baseSalary: 0,
    advanceDeduction: 0,
    bonus: 0,
    paymentMethod: 'bank',
    reference: '',
    notes: '',
    recordAsExpense: true,
  };
}

function createInitialBorrowForm() {
  return {
    amount: '',
    date: getTodayLocal(),
    reason: 'Personal Emergency Advance',
    paymentMethod: 'cash',
    notes: '',
  };
}

export default function Employees() {
  const { can } = useAuth();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [payModalEmp, setPayModalEmp] = useState(null);
  const [borrowModalEmp, setBorrowModalEmp] = useState(null);
  const [historyModalEmp, setHistoryModalEmp] = useState(null);
  const [editingEmp, setEditingEmp] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Forms
  const [addForm, setAddForm] = useState(createInitialAddForm);
  const [payForm, setPayForm] = useState(createInitialPayForm);
  const [borrowForm, setBorrowForm] = useState(createInitialBorrowForm);
  const [editForm, setEditForm] = useState({
    name: '',
    jobTitle: '',
    department: 'Retail Sales',
    phone: '',
    email: '',
    salary: 0,
    bankAccount: '',
    status: 'active',
  });
  const [submitting, setSubmitting] = useState(false);

  const reloadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const eRes = await api.get('/employees?limit=100');
      setEmployees(eRes.data.data.items || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load employee records';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchEmployees() {
      try {
        const eRes = await api.get('/employees?limit=100', { signal: controller.signal });
        if (active) {
          setEmployees(eRes.data.data.items || []);
          setError(null);
        }
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load employee records';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchEmployees();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const q = search.toLowerCase().trim();
      const matchSearch =
        !q ||
        emp.name?.toLowerCase().includes(q) ||
        emp.employeeCode?.toLowerCase().includes(q) ||
        emp.phone?.includes(q) ||
        emp.department?.toLowerCase().includes(q);
      const matchDept = !selectedDept || emp.department === selectedDept;
      return matchSearch && matchDept;
    });
  }, [employees, search, selectedDept]);

  const activeEmployees = useMemo(
    () => employees.filter((emp) => emp.status !== 'resigned'),
    [employees]
  );
  const totalMonthlyPayroll = useMemo(
    () => activeEmployees.reduce((acc, emp) => acc + (Number(emp.salary) || 0), 0),
    [activeEmployees]
  );
  const totalActiveAdvance = useMemo(
    () => employees.reduce((acc, emp) => acc + (Number(emp.advanceBalance) || 0), 0),
    [employees]
  );

  // 1. Create Employee
  const closeAddModal = () => {
    setShowAddModal(false);
    setAddForm(createInitialAddForm());
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!addForm.name.trim() || !addForm.jobTitle.trim()) {
      toast.error('Staff name and job title are required.');
      return;
    }
    const salary = Number(addForm.salary);
    if (!Number.isFinite(salary) || salary < 0) {
      toast.error('Base monthly salary cannot be negative.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/employees', {
        ...addForm,
        name: addForm.name.trim(),
        jobTitle: addForm.jobTitle.trim(),
        phone: addForm.phone.trim(),
        email: addForm.email.trim(),
        bankAccount: addForm.bankAccount.trim(),
        salary,
      });
      toast.success(`Employee profile created for ${addForm.name.trim()}`);
      closeAddModal();
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to create employee profile');
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Pay Salary
  const openPayModal = (emp) => {
    setPayModalEmp(emp);
    const base = Number(emp.salary) || 0;
    const maxAdv = Number(emp.advanceBalance) || 0;
    setPayForm({
      month: getCurrentMonthLabel(),
      baseSalary: base,
      advanceDeduction: maxAdv > 0 ? Math.min(5000, maxAdv) : 0,
      bonus: 0,
      paymentMethod: 'bank',
      reference: buildSalaryReference(emp.employeeCode),
      notes: 'Monthly showroom compensation',
      recordAsExpense: true,
    });
  };

  const handlePaySalary = async (e) => {
    e.preventDefault();
    if (!payModalEmp) return;
    if (!payForm.month.trim()) {
      toast.error('Salary month is required.');
      return;
    }
    const base = Number(payForm.baseSalary);
    const ded = Number(payForm.advanceDeduction) || 0;
    const bonus = Number(payForm.bonus) || 0;
    if (base < 0 || ded < 0 || bonus < 0) {
      toast.error('Salary, deduction, and bonus values cannot be negative.');
      return;
    }
    if (ded > (payModalEmp.advanceBalance || 0)) {
      toast.error('Advance deduction exceeds outstanding advance balance.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post(`/employees/${payModalEmp._id}/payout`, {
        ...payForm,
        month: payForm.month.trim(),
        baseSalary: base,
        advanceDeduction: ded,
        bonus,
      });
      toast.success(res.data.message || `Salary paid to ${payModalEmp.name}`);
      setPayModalEmp(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to process salary payout');
    } finally {
      setSubmitting(false);
    }
  };

  // 3. Record Borrow / Advance
  const openBorrowModal = (emp) => {
    setBorrowModalEmp(emp);
    setBorrowForm({
      amount: '',
      date: getTodayLocal(),
      reason: 'Personal Emergency Advance',
      paymentMethod: 'cash',
      notes: '',
    });
  };

  const handleRecordBorrow = async (e) => {
    e.preventDefault();
    if (!borrowModalEmp) return;
    const amount = Number(borrowForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Advance amount must be greater than zero.');
      return;
    }
    if (!borrowForm.reason.trim()) {
      toast.error('Reason for advance is required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post(`/employees/${borrowModalEmp._id}/borrow`, {
        ...borrowForm,
        amount,
        reason: borrowForm.reason.trim(),
        notes: borrowForm.notes.trim(),
      });
      toast.success(res.data.message || `Advance recorded for ${borrowModalEmp.name}`);
      setBorrowModalEmp(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to record advance');
    } finally {
      setSubmitting(false);
    }
  };

  // 4. Edit Employee (clean decoupled state)
  const openEditModal = (emp) => {
    setEditingEmp(emp);
    setEditForm({
      name: emp.name || '',
      jobTitle: emp.jobTitle || '',
      department: emp.department || 'Retail Sales',
      phone: emp.phone || '',
      email: emp.email || '',
      salary: Number(emp.salary) || 0,
      bankAccount: emp.bankAccount || '',
      status: emp.status || 'active',
    });
  };

  const handleUpdateEmployee = async (e) => {
    e.preventDefault();
    if (!editingEmp) return;
    if (!editForm.name.trim()) {
      toast.error('Staff name is required.');
      return;
    }
    const salary = Number(editForm.salary);
    if (!Number.isFinite(salary) || salary < 0) {
      toast.error('Base monthly salary cannot be negative.');
      return;
    }

    setSubmitting(true);
    try {
      await api.put(`/employees/${editingEmp._id}`, {
        name: editForm.name.trim(),
        jobTitle: editForm.jobTitle.trim(),
        department: editForm.department,
        phone: editForm.phone.trim(),
        email: editForm.email.trim(),
        salary,
        bankAccount: editForm.bankAccount.trim(),
        status: editForm.status,
      });
      toast.success(`Updated profile for ${editForm.name.trim()}`);
      setEditingEmp(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update employee');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/employees/${deleteTarget._id}`);
      toast.success(`Employee "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete employee');
    } finally {
      setDeleteLoading(false);
    }
  };

  const netPayable = Math.max(
    0,
    Number(payForm.baseSalary || 0) - Number(payForm.advanceDeduction || 0) + Number(payForm.bonus || 0)
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
            Staff Salary & Payroll Management
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage showroom staff, record monthly salary payouts, and track advance borrow history.
          </p>
        </div>

        {can('employees:create') && (
          <button
            type="button"
            onClick={() => {
              closeAddModal();
              setShowAddModal(true);
            }}
            className="flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Staff</span>
          </button>
        )}
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Active Staff</span>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{activeEmployees.length} Members</p>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Monthly Salary Commitment</span>
            <p className="text-xl font-bold text-slate-900 mt-0.5">₹{totalMonthlyPayroll.toLocaleString('en-IN')}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700">
            <Wallet className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Outstanding Advances</span>
            <p className="text-xl font-bold text-indigo-700 mt-0.5">₹{totalActiveAdvance.toLocaleString('en-IN')}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600">
            <ArrowDownLeft className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Department Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <label htmlFor="emp-search-input" className="sr-only">Search staff</label>
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            id="emp-search-input"
            name="search"
            type="text"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by employee name, code, phone, or department..."
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="w-full sm:w-52">
          <select
            id="emp-dept-filter"
            name="department"
            aria-label="Filter by department"
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-600"
          >
            <option value="">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="Employee Payroll and Directory Table" className="w-full text-left text-xs text-slate-700">
            <caption className="sr-only">Staff Payroll Directory</caption>
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th scope="col" className="py-3 px-4">Code</th>
                <th scope="col" className="py-3 px-4">Staff Member</th>
                <th scope="col" className="py-3 px-4">Role & Department</th>
                <th scope="col" className="py-3 px-4 text-right">Base Salary</th>
                <th scope="col" className="py-3 px-4 text-right">Advance Balance</th>
                <th scope="col" className="py-3 px-4 text-center">Status</th>
                <th scope="col" className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Loading staff directory...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center space-y-2">
                    <p className="text-xs font-semibold text-rose-600">{error}</p>
                    <button
                      type="button"
                      onClick={reloadData}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0F172A] text-white cursor-pointer"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-14 text-center">
                    <UserCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No Staff Records Found</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {search || selectedDept ? 'Try clearing your search or department filter.' : 'Click "Add New Staff" above to onboard an employee.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-600">{emp.employeeCode}</td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{emp.phone || emp.email || '—'}</div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">{emp.jobTitle}</div>
                      <div className="text-[10px] text-slate-500">{emp.department}</div>
                    </td>

                    <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                      ₹{(Number(emp.salary) || 0).toLocaleString('en-IN')}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      {emp.advanceBalance > 0 ? (
                        <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                          ₹{Number(emp.advanceBalance).toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-slate-400">₹0</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase border ${emp.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : emp.status === 'on_leave'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                        {emp.status?.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {can('employees:edit') && emp.status !== 'resigned' && (
                        <>
                          <button
                            type="button"
                            aria-label={`Process monthly salary for ${emp.name}`}
                            onClick={() => openPayModal(emp)}
                            title="Process Monthly Salary"
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-xs inline-flex items-center space-x-1"
                          >
                            <DollarSign className="w-3 h-3" />
                            <span>Pay</span>
                          </button>

                          <button
                            type="button"
                            aria-label={`Record advance loan for ${emp.name}`}
                            onClick={() => openBorrowModal(emp)}
                            title="Record Advance Loan"
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer shadow-xs inline-flex items-center space-x-1"
                          >
                            <ArrowDownLeft className="w-3 h-3 text-indigo-600" />
                            <span>Advance</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        aria-label={`View borrow and payroll history for ${emp.name}`}
                        onClick={() => setHistoryModalEmp(emp)}
                        title="View Borrow & Payroll History"
                        className="p-1 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>

                      {can('employees:edit') && (
                        <button
                          type="button"
                          aria-label={`Edit staff profile for ${emp.name}`}
                          onClick={() => openEditModal(emp)}
                          title="Edit Staff Info"
                          className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {can('employees:delete') && (
                        <button
                          type="button"
                          aria-label={`Delete staff member ${emp.name}`}
                          onClick={() => setDeleteTarget(emp)}
                          title="Delete Staff Member"
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 1. ADD EMPLOYEE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Add New Staff Member</h3>
              <button type="button" aria-label="Close add staff modal" onClick={closeAddModal} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label htmlFor="add-emp-name" className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  id="add-emp-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  placeholder="e.g. Farhan Siddiqui"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-emp-job" className="block font-semibold text-slate-700 mb-1">Job Title *</label>
                  <input
                    id="add-emp-job"
                    name="jobTitle"
                    type="text"
                    required
                    autoComplete="organization-title"
                    value={addForm.jobTitle}
                    onChange={(e) => setAddForm({ ...addForm, jobTitle: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="add-emp-dept" className="block font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    id="add-emp-dept"
                    name="department"
                    value={addForm.department}
                    onChange={(e) => setAddForm({ ...addForm, department: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="add-emp-phone" className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input
                    id="add-emp-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={addForm.phone}
                    onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                    placeholder="+91 98765 00000"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="add-emp-salary" className="block font-semibold text-slate-700 mb-1">Monthly Base Salary (₹) *</label>
                  <input
                    id="add-emp-salary"
                    name="salary"
                    type="number"
                    required
                    min="0"
                    autoComplete="off"
                    value={addForm.salary}
                    onChange={(e) => setAddForm({ ...addForm, salary: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="add-emp-bank" className="block font-semibold text-slate-700 mb-1">Bank Account / IFSC</label>
                <input
                  id="add-emp-bank"
                  name="bankAccount"
                  type="text"
                  autoComplete="off"
                  value={addForm.bankAccount}
                  onChange={(e) => setAddForm({ ...addForm, bankAccount: e.target.value })}
                  placeholder="HDFC0001234 - 50100..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeAddModal}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. PAY SALARY MODAL */}
      {payModalEmp && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Salary Payout Voucher</h3>
                  <p className="text-xs text-slate-500">{payModalEmp.name} ({payModalEmp.employeeCode})</p>
                </div>
              </div>
              <button type="button" aria-label="Close salary payout modal" onClick={() => setPayModalEmp(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePaySalary} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-salary-month" className="block font-semibold text-slate-700 mb-1">Salary Month *</label>
                  <input
                    id="pay-salary-month"
                    name="month"
                    type="text"
                    required
                    autoComplete="off"
                    value={payForm.month}
                    onChange={(e) => setPayForm({ ...payForm, month: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label htmlFor="pay-salary-method" className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    id="pay-salary-method"
                    name="paymentMethod"
                    value={payForm.paymentMethod}
                    onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                  >
                    <option value="bank">Bank Transfer (NEFT)</option>
                    <option value="cash">Cash Counter Drawer</option>
                    <option value="upi">UPI / Online</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="pay-salary-base" className="block font-semibold text-slate-700 mb-1">Base Salary (₹)</label>
                  <input
                    id="pay-salary-base"
                    name="baseSalary"
                    type="number"
                    required
                    min="0"
                    autoComplete="off"
                    value={payForm.baseSalary}
                    onChange={(e) => setPayForm({ ...payForm, baseSalary: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label htmlFor="pay-salary-advance" className="block font-semibold text-slate-700 mb-1">
                    Advance Deduct (₹)
                    {payModalEmp.advanceBalance > 0 && (
                      <span className="text-indigo-600 text-[10px] block font-normal">Max: ₹{payModalEmp.advanceBalance}</span>
                    )}
                  </label>
                  <input
                    id="pay-salary-advance"
                    name="advanceDeduction"
                    type="number"
                    min="0"
                    max={payModalEmp.advanceBalance || 0}
                    autoComplete="off"
                    value={payForm.advanceDeduction}
                    onChange={(e) => setPayForm({ ...payForm, advanceDeduction: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label htmlFor="pay-salary-bonus" className="block font-semibold text-slate-700 mb-1">Incentive / Bonus (₹)</label>
                  <input
                    id="pay-salary-bonus"
                    name="bonus"
                    type="number"
                    min="0"
                    autoComplete="off"
                    value={payForm.bonus}
                    onChange={(e) => setPayForm({ ...payForm, bonus: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Net Payout Calculation */}
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-800 uppercase block">Net Payout Amount</span>
                  <span className="text-[10px] text-emerald-600">Base Salary &ndash; Advance Deduction + Bonus</span>
                </div>
                <span className="text-2xl font-bold text-emerald-700">
                  ₹{netPayable.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pay-salary-ref" className="block font-semibold text-slate-700 mb-1">Reference / UTR / Voucher</label>
                  <input
                    id="pay-salary-ref"
                    name="reference"
                    type="text"
                    autoComplete="off"
                    value={payForm.reference}
                    onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                    placeholder="e.g. UTR-98765432"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label htmlFor="pay-salary-notes" className="block font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    id="pay-salary-notes"
                    name="notes"
                    type="text"
                    autoComplete="off"
                    value={payForm.notes}
                    onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                    placeholder="e.g. Monthly salary"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="recordExpense"
                  name="recordAsExpense"
                  checked={payForm.recordAsExpense}
                  onChange={(e) => setPayForm({ ...payForm, recordAsExpense: e.target.checked })}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <label htmlFor="recordExpense" className="text-xs text-slate-700">
                  Record in Operating Expenses under <strong>Salaries & Payroll</strong>
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setPayModalEmp(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {submitting ? 'Processing...' : `Disburse ₹${netPayable.toLocaleString('en-IN')}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. BORROW / ADVANCE MODAL */}
      {borrowModalEmp && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
                  <ArrowDownLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Record Salary Advance</h3>
                  <p className="text-xs text-slate-500">{borrowModalEmp.name} (Current: ₹{borrowModalEmp.advanceBalance || 0})</p>
                </div>
              </div>
              <button type="button" aria-label="Close salary advance modal" onClick={() => setBorrowModalEmp(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordBorrow} className="space-y-3.5 text-xs">
              <div>
                <label htmlFor="borrow-emp-amount" className="block font-semibold text-slate-700 mb-1">Advance Amount (₹) *</label>
                <input
                  id="borrow-emp-amount"
                  name="amount"
                  type="number"
                  required
                  min="1"
                  autoComplete="off"
                  value={borrowForm.amount}
                  onChange={(e) => setBorrowForm({ ...borrowForm, amount: e.target.value })}
                  placeholder="e.g. 5000"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-lg font-bold text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="borrow-emp-date" className="block font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    id="borrow-emp-date"
                    name="date"
                    type="date"
                    autoComplete="off"
                    required
                    value={borrowForm.date}
                    onChange={(e) => setBorrowForm({ ...borrowForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="borrow-emp-method" className="block font-semibold text-slate-700 mb-1">Disbursed Via</label>
                  <select
                    id="borrow-emp-method"
                    name="paymentMethod"
                    value={borrowForm.paymentMethod}
                    onChange={(e) => setBorrowForm({ ...borrowForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="cash">Cash Counter</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="upi">UPI</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="borrow-emp-reason" className="block font-semibold text-slate-700 mb-1">Reason for Advance *</label>
                <input
                  id="borrow-emp-reason"
                  name="reason"
                  type="text"
                  required
                  autoComplete="off"
                  value={borrowForm.reason}
                  onChange={(e) => setBorrowForm({ ...borrowForm, reason: e.target.value })}
                  placeholder="e.g. Personal emergency advance"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="borrow-emp-notes" className="block font-semibold text-slate-700 mb-1">Notes / Terms</label>
                <textarea
                  id="borrow-emp-notes"
                  name="notes"
                  rows="2"
                  value={borrowForm.notes}
                  onChange={(e) => setBorrowForm({ ...borrowForm, notes: e.target.value })}
                  placeholder="Deductible in monthly salary..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setBorrowModalEmp(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Authorize Advance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. BORROW & PAYROLL AUDIT HISTORY MODAL */}
      {historyModalEmp && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Borrow & Payroll Audit History</h3>
                <p className="text-xs text-slate-500">
                  {historyModalEmp.name} &bull; Code: {historyModalEmp.employeeCode} &bull; Outstanding Advance:{' '}
                  <strong className="text-slate-900">₹{historyModalEmp.advanceBalance || 0}</strong>
                </p>
              </div>
              <button type="button" aria-label="Close audit history modal" onClick={() => setHistoryModalEmp(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-2 flex items-center space-x-1.5">
                <ArrowDownLeft className="w-3.5 h-3.5 text-indigo-600" />
                <span>Advance Borrow Ledger</span>
              </h4>

              {(!historyModalEmp.borrowHistory || historyModalEmp.borrowHistory.length === 0) ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-400">
                  No advance borrow records logged for this employee.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {historyModalEmp.borrowHistory.map((item, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between text-xs hover:bg-slate-50">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-slate-900">₹{item.amount?.toLocaleString('en-IN')}</span>
                          <span className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-bold ${item.status === 'settled' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}>
                            {item.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">{item.reason}</p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {new Date(item.date).toLocaleDateString()} &bull; Disbursed via {item.paymentMethod}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 block">Settled:</span>
                        <strong className="text-xs text-slate-800">₹{item.settledAmount || 0}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-2 flex items-center space-x-1.5">
                <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                <span>Disbursed Payroll History</span>
              </h4>

              {(!historyModalEmp.payrollHistory || historyModalEmp.payrollHistory.length === 0) ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-400">
                  No past salary disbursements recorded.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                  {historyModalEmp.payrollHistory.map((p, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between text-xs hover:bg-slate-50">
                      <div>
                        <span className="font-bold text-slate-900 text-sm">{p.month}</span>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Base: ₹{p.baseSalary?.toLocaleString('en-IN')} | Deductions: ₹{p.advanceDeduction || 0} | Bonus: ₹{p.bonus || 0}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          Paid on {new Date(p.paymentDate).toLocaleDateString()} via {p.paymentMethod?.toUpperCase()} {p.reference ? `(${p.reference})` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-emerald-700 font-bold block uppercase">Net Disbursed:</span>
                        <strong className="text-base font-bold text-emerald-700">₹{p.netPaid?.toLocaleString('en-IN')}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setHistoryModalEmp(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
              >
                Close Audit History
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. EDIT STAFF MODAL */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Edit Staff Profile</h3>
              <button type="button" aria-label="Close edit staff modal" onClick={() => setEditingEmp(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateEmployee} className="space-y-3 text-xs">
              <div>
                <label htmlFor="edit-emp-name" className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  id="edit-emp-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-emp-job" className="block font-semibold text-slate-700 mb-1">Job Title</label>
                  <input
                    id="edit-emp-job"
                    name="jobTitle"
                    type="text"
                    autoComplete="organization-title"
                    value={editForm.jobTitle}
                    onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-emp-dept" className="block font-semibold text-slate-700 mb-1">Department</label>
                  <select
                    id="edit-emp-dept"
                    name="department"
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-emp-phone" className="block font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    id="edit-emp-phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-emp-salary" className="block font-semibold text-slate-700 mb-1">Base Monthly Salary (₹)</label>
                  <input
                    id="edit-emp-salary"
                    name="salary"
                    type="number"
                    min="0"
                    autoComplete="off"
                    value={editForm.salary}
                    onChange={(e) => setEditForm({ ...editForm, salary: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-emp-bank" className="block font-semibold text-slate-700 mb-1">Bank Account / IFSC</label>
                  <input
                    id="edit-emp-bank"
                    name="bankAccount"
                    type="text"
                    autoComplete="off"
                    value={editForm.bankAccount}
                    onChange={(e) => setEditForm({ ...editForm, bankAccount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-emp-status" className="block font-semibold text-slate-700 mb-1">Employment Status</label>
                  <select
                    id="edit-emp-status"
                    name="status"
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="resigned">Resigned</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingEmp(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-xs cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Staff Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Staff Record?"
        subtitle="Remove this employee profile from active payroll."
        message={deleteTarget ? `${deleteTarget.name} (${deleteTarget.employeeCode})` : ''}
        details={deleteTarget ? [
          `Role: ${deleteTarget.jobTitle} — ${deleteTarget.department}`,
          `Outstanding Advance: ₹${(deleteTarget.advanceBalance || 0).toLocaleString('en-IN')}`,
        ] : []}
        confirmLabel="Confirm Delete"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
