import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Plus,
  Search,
  X,
  Edit2,
  Trash2,
} from 'lucide-react';
import { toast } from '../utils/toast';
import api from '../services/api';
import { useAuth } from '../contexts/useAuth';
import ConfirmModal from '../components/ConfirmModal';
import { TablePagination } from '../components/TableControls';
import { paginateList } from '../utils/pagination';

const INITIAL_USER_FORM = {
  name: '',
  email: '',
  password: '',
  role: '',
  maxDiscountPercent: 10,
};

export default function Users() {
  const { can } = useAuth();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Add User Modal State
  const [showModal, setShowModal] = useState(false);
  const [createSaving, setCreateSaving] = useState(false);
  const [form, setForm] = useState(INITIAL_USER_FORM);

  // Edit User Modal State
  const [editingUser, setEditingUser] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    role: '',
    maxDiscountPercent: 10,
    status: 'active',
    password: '',
  });

  // Delete User Modal State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Search + row limit
  const [userSearch, setUserSearch] = useState('');
  const [userRowsPerPage, setUserRowsPerPage] = useState(10);
  const [userPage, setUserPage] = useState(1);

  const reloadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, rRes] = await Promise.all([api.get('/users'), api.get('/roles')]);
      setUsers(uRes.data.data.items || []);
      setRoles(rRes.data.data.roles || []);
    } catch (err) {
      const msg = err.response?.data?.error?.message || 'Failed to load user accounts';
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
      try {
        const [uRes, rRes] = await Promise.all([
          api.get('/users', { signal: controller.signal }),
          api.get('/roles', { signal: controller.signal }),
        ]);
        if (active) {
          setUsers(uRes.data.data.items || []);
          setRoles(rRes.data.data.roles || []);
          setError(null);
        }
      } catch (err) {
        if (active && err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          const msg = err.response?.data?.error?.message || 'Failed to load user accounts';
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchAll();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const closeCreateModal = () => {
    setShowModal(false);
    setForm(INITIAL_USER_FORM);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      toast.error('Full name and work email are required.');
      return;
    }
    if (form.password.trim().length < 8) {
      toast.error('Password must be at least 8 characters long.');
      return;
    }
    const maxDisc = Number(form.maxDiscountPercent);
    if (!Number.isFinite(maxDisc) || maxDisc < 0 || maxDisc > 100) {
      toast.error('Max cashier discount must be between 0% and 100%.');
      return;
    }

    setCreateSaving(true);
    try {
      await api.post('/users', {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role || undefined,
        maxDiscountPercent: maxDisc,
      });
      closeCreateModal();
      toast.success('Staff account created');
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to create user');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setEditForm({
      name: u.name || '',
      phone: u.phone || '',
      role: u.role?._id || u.role || '',
      maxDiscountPercent: u.maxDiscountPercent ?? u.role?.maxDiscountPercent ?? 10,
      status: u.status || 'active',
      password: '',
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editForm.name.trim()) {
      toast.error('Full name is required.');
      return;
    }
    const maxDisc = Number(editForm.maxDiscountPercent);
    if (!Number.isFinite(maxDisc) || maxDisc < 0 || maxDisc > 100) {
      toast.error('Max discount must be between 0% and 100%.');
      return;
    }
    const trimmedPassword = editForm.password.trim();
    if (trimmedPassword.length > 0 && trimmedPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }

    setEditSaving(true);
    try {
      const payload = {
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
        role: editingUser.isMasterAdmin ? undefined : (editForm.role || null),
        maxDiscountPercent: maxDisc,
        status: editingUser.isMasterAdmin ? 'active' : editForm.status,
      };
      if (trimmedPassword.length >= 8) {
        payload.password = trimmedPassword;
      }

      await api.put(`/users/${editingUser._id}`, payload);
      setEditingUser(null);
      toast.success('Staff account updated');
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to update user');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/users/${deleteTarget._id}`);
      toast.success(`Account for "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      reloadData();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to delete user');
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
            Staff & Users
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage staff accounts, roles, discount thresholds, and system permissions.
          </p>
        </div>

        {can('users:create') && (
          <button
            type="button"
            onClick={() => {
              closeCreateModal();
              setShowModal(true);
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Staff</span>
          </button>
        )}
      </div>

      {/* Search */}
      <div className="relative w-full max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
        <input
          type="text"
          value={userSearch}
          onChange={(e) => { setUserSearch(e.target.value); setUserPage(1); }}
          placeholder="Search staff by name, email or role..."
          className="w-full pl-8 pr-7 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600"
        />
        {userSearch && (
          <button type="button" onClick={() => { setUserSearch(''); setUserPage(1); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Users table */}
      {(() => {
        const filtU = users.filter(u => {
          if (!userSearch.trim()) return true;
          const q = userSearch.toLowerCase();
          return (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q) || (u.role?.name || '').toLowerCase().includes(q);
        });
        const { pagedItems: pagedU, totalPages: totalPgU, safePage: safePgU } = paginateList(filtU, userPage, userRowsPerPage);
        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table aria-label="Staff User Accounts Table" className="w-full text-left text-xs text-slate-700">
                <caption className="sr-only">Staff User Accounts and RBAC Permissions Table</caption>
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-200 font-semibold">
                  <tr>
                    <th scope="col" className="px-4 py-3">Staff User</th>
                    <th scope="col" className="px-4 py-3">Role</th>
                    <th scope="col" className="px-4 py-3 text-center">Discount Limit</th>
                    <th scope="col" className="px-4 py-3 text-center">Status</th>
                    <th scope="col" className="px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan="5" className="text-center py-10 text-slate-400">
                        <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                        Loading user accounts...
                      </td>
                    </tr>
                  ) : error ? (
                    <tr>
                      <td colSpan="5" className="text-center py-10 space-y-2">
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
                  ) : filtU.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="text-center py-12">
                        <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="font-semibold text-slate-700">No Staff User Accounts Found</p>
                      </td>
                    </tr>
                  ) : (
                    pagedU.map((u) => (
                      <tr key={u._id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{u.name}</p>
                          <p className="text-[10px] text-slate-400">{u.email}</p>
                        </td>

                        <td className="px-4 py-3">
                          {u.isMasterAdmin ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700">
                              Administrator
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                              {u.role?.name || 'Standard Staff'}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center font-medium text-slate-700">
                          {u.isMasterAdmin ? '100%' : `${u.maxDiscountPercent ?? u.role?.maxDiscountPercent ?? 10}%`}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium uppercase ${u.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                            }`}>
                            {u.status}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center space-x-1">
                            {can('users:edit') && (
                              <button
                                type="button"
                                aria-label={`Edit staff account for ${u.name}`}
                                onClick={() => openEditModal(u)}
                                title="Edit"
                                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {can('users:delete') && (
                              <button
                                type="button"
                                disabled={u.isMasterAdmin}
                                aria-label={`Delete staff account for ${u.name}`}
                                onClick={() => setDeleteTarget(u)}
                                title={u.isMasterAdmin ? 'Cannot delete Administrator' : 'Delete'}
                                className={`p-1 rounded transition-colors ${u.isMasterAdmin
                                  ? 'text-slate-200 cursor-not-allowed'
                                  : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                                  }`}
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
              safePage={safePgU}
              totalPages={totalPgU}
              totalItems={filtU.length}
              rowsPerPage={userRowsPerPage}
              onPageChange={setUserPage}
              onRowsPerPageChange={(n) => { setUserRowsPerPage(n); setUserPage(1); }}
              selectId="users-rows-per-page"
            />
          </div>
        );
      })()}

      {/* Add User Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Create Staff Account</h3>
              <button type="button" aria-label="Close create user modal" onClick={closeCreateModal} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="create-user-name" className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  id="create-user-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="create-user-email" className="block font-medium text-slate-700 mb-1">Work Email Address *</label>
                <input
                  id="create-user-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="e.g. rahul@perfume.com"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="create-user-password" className="block font-medium text-slate-700 mb-1">Account Password *</label>
                <input
                  id="create-user-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="create-user-role" className="block font-medium text-slate-700 mb-1">Security Role</label>
                <select
                  id="create-user-role"
                  name="role"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="">Standard Staff</option>
                  {roles.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="create-user-discount" className="block font-medium text-slate-700 mb-1">Max Cashier Discount (%)</label>
                <input
                  id="create-user-discount"
                  name="maxDiscountPercent"
                  type="number"
                  min="0"
                  max="100"
                  autoComplete="off"
                  value={form.maxDiscountPercent}
                  onChange={(e) => setForm({ ...form, maxDiscountPercent: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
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
                  {createSaving ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit Staff Account</h3>
                <p className="text-[11px] text-slate-500 font-mono">{editingUser.email}</p>
              </div>
              <button type="button" aria-label="Close edit user modal" onClick={() => setEditingUser(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="space-y-4 mt-4 text-xs">
              <div>
                <label htmlFor="edit-user-name" className="block font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  id="edit-user-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="edit-user-phone" className="block font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  id="edit-user-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="edit-user-role" className="block font-medium text-slate-700 mb-1">Security Role</label>
                <select
                  id="edit-user-role"
                  name="role"
                  disabled={editingUser.isMasterAdmin}
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="">Standard Staff</option>
                  {roles.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-user-discount" className="block font-medium text-slate-700 mb-1">Max Discount (%)</label>
                  <input
                    id="edit-user-discount"
                    name="maxDiscountPercent"
                    type="number"
                    min="0"
                    max="100"
                    autoComplete="off"
                    value={editForm.maxDiscountPercent}
                    onChange={(e) => setEditForm({ ...editForm, maxDiscountPercent: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="edit-user-status" className="block font-medium text-slate-700 mb-1">Account Status</label>
                  <select
                    id="edit-user-status"
                    name="status"
                    disabled={editingUser.isMasterAdmin}
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive / Suspended</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="edit-user-password" className="block font-medium text-slate-700 mb-1">Reset Password (leave empty to keep current)</label>
                <input
                  id="edit-user-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  value={editForm.password}
                  onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                  placeholder="New password (min 8 characters)"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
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

      {/* Delete User Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Staff Account?"
        subtitle="Revoke portal access and remove this user account."
        message={deleteTarget ? `${deleteTarget.name} (${deleteTarget.email})` : ''}
        confirmLabel="Delete Account"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
