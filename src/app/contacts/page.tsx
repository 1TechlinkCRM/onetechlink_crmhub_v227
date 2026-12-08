'use client';
import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore, ROLE_FIXED_BRAND, UserRole } from '@/lib/crmStore';
import { createClient } from '@/lib/supabase/client';

type BrandView = string;
type ActiveTab = 'contacts' | 'user-management';

interface CRMUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  brand: string;
  department: string | null;
  is_active: boolean;
  is_temp_password: boolean;
  created_at: string;
  generated_password: string | null;
}

const CRM_ROLES = ['Customer Support', 'Customer Support 1Tech Academy', 'Customer Support Qwikkie', 'Head of Customer Support', 'Social Media Manager', 'BDM_Support', 'BDM', 'Digital Marketing', 'Head of Digital Media', 'Management'];
const ALL_DEPARTMENTS = ['Digital Marketing', 'BDM', 'Customer Care Representative', 'Management'];

const roleColors: Record<string, string> = {
  'CRM Admin': 'bg-purple-100 text-purple-700',
  'Customer Support': 'bg-blue-100 text-blue-700',
  'Customer Support 1Tech Academy': 'bg-purple-100 text-purple-700',
  'Customer Support Qwikkie': 'bg-orange-100 text-orange-700',
  'BDM': 'bg-green-100 text-green-700',
  'Digital Marketing': 'bg-amber-100 text-amber-700',
  'Head of Digital Media': 'bg-rose-100 text-rose-700',
  'Management': 'bg-indigo-100 text-indigo-700',
};

interface Toast { id: number; msg: string; type: 'success' | 'error' }

const USERS_PER_PAGE = 8;

export default function ContactsPage() {
  return (
    <Suspense fallback={null}>
      <ContactsPageInner />
    </Suspense>
  );
}

function ContactsPageInner() {
  const searchParams = useSearchParams();
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [allBrands, setAllBrands] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    return 'contacts';
  });

  // Sync activeTab with URL search param
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'user-management') {
      setActiveTab('user-management');
    } else {
      setActiveTab('contacts');
    }
  }, [searchParams]);

  // Shared user data (used by both tabs)
  const [crmUsers, setCrmUsers] = useState<CRMUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Contacts tab filters
  const [contactSearch, setContactSearch] = useState('');

  // Pagination state for Users tab
  const [usersPage, setUsersPage] = useState(1);

  // Pagination state for User Management tab
  const [mgmtPage, setMgmtPage] = useState(1);

  // User Details modal state
  const [selectedUser, setSelectedUser] = useState<CRMUser | null>(null);
  const [showUserDetails, setShowUserDetails] = useState(false);
  const [showGeneratedPassword, setShowGeneratedPassword] = useState(false);

  // User management state
  const [showUserModal, setShowUserModal] = useState(false);
  const [userFormErrors, setUserFormErrors] = useState<Record<string, string>>({});
  const [creatingUser, setCreatingUser] = useState(false);
  const [userForm, setUserForm] = useState({
    username: '',
    email: '',
    tempPassword: '',
    role: 'Customer Support',
    brand: '1Tech Academy' as BrandView,
    department: '',
  });

  // Edit user state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingUser, setEditingUser] = useState<CRMUser | null>(null);
  const [editForm, setEditForm] = useState({ full_name: '', role: '', brand: '', department: '', is_active: true });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [editSaving, setEditSaving] = useState(false);

  // Delete user state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingUser, setDeletingUser] = useState<CRMUser | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Reset password state (System Admin only)
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetUser, setResetUser] = useState<CRMUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => {
      setCurrentUser({ ...crmStore.currentUser });
      setAllBrands([...crmStore.brands]);
    });
    setAllBrands([...crmStore.brands]);
    return unsub;
  }, []);

  const isCRMAdmin = currentUser.role === 'CRM Admin';
  const isSystemAdmin = currentUser.role === 'System Admin';
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const hasAccess = isCRMAdmin || isSystemAdmin || isHeadCS;
  const isViewOnly = isHeadCS; // Head of CS can only view, not manage

  // If Head of CS, show view-only contacts list (no user management tab)
  if (isHeadCS) {
    return (
      <Suspense fallback={null}>
        <ContactsPageInner />
      </Suspense>
    );
  }

  // Helper: write an entry to account_activity_log
  async function logAccountAction(
    actionType: string,
    targetUser: { id?: string; email: string; full_name?: string | null },
    details: string,
    metadata?: Record<string, unknown>
  ) {
    try {
      const supabase = createClient();
      const { data: authData } = await supabase.auth.getUser();
      await supabase.from('account_activity_log').insert({
        actor_id: authData?.user?.id || null,
        actor_name: currentUser.name,
        actor_role: currentUser.role,
        performed_by_name: currentUser.name,
        performed_by_email: currentUser.email,
        action_type: actionType,
        target_user_id: targetUser.id || null,
        target_user_email: targetUser.email,
        target_user_name: targetUser.full_name || '',
        details: { message: details, ...(metadata || {}) },
      });
    } catch {
      // silently fail — logging should never block the main action
    }
  }

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  }

  const loadCRMUsers = useCallback(async () => {
    if (!hasAccess) return;
    setUsersLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('user_profiles')
        .select('id, email, full_name, role, brand, department, is_active, is_temp_password, created_at, generated_password')
        .order('created_at', { ascending: false });

      if (!error && data) {
        setCrmUsers(data as CRMUser[]);
      }
    } catch {
      // silently fail
    } finally {
      setUsersLoading(false);
    }
  }, [hasAccess]);

  useEffect(() => {
    loadCRMUsers();
  }, [loadCRMUsers]);

  // Real-time sync of the user list across sessions/devices
  useEffect(() => {
    if (!hasAccess) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`contacts-users-realtime-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string })?.id;
          if (oldId) setCrmUsers(prev => prev.filter(u => u.id !== oldId));
        } else {
          const row = payload.new as Partial<CRMUser> & { id: string };
          setCrmUsers(prev => {
            const exists = prev.some(u => u.id === row.id);
            if (exists) return prev.map(u => (u.id === row.id ? { ...u, ...row } as CRMUser : u));
            return [row as CRMUser, ...prev];
          });
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') loadCRMUsers();
      });

    const resync = () => { if (document.visibilityState === 'visible') loadCRMUsers(); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    const poll = setInterval(resync, 30000);

    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [hasAccess, loadCRMUsers]);

  function validateUserForm() {
    const errors: Record<string, string> = {};
    if (!userForm.username.trim()) errors.username = 'Username is required';
    if (!userForm.email.trim()) errors.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userForm.email)) errors.email = 'Invalid email address';
    if (!userForm.tempPassword.trim()) errors.tempPassword = 'Temporary password is required';
    else if (userForm.tempPassword.length < 8) errors.tempPassword = 'Password must be at least 8 characters';
    if (!userForm.role) errors.role = 'Role is required';
    if (!userForm.brand) errors.brand = 'Brand access is required';
    return errors;
  }

  function generateTempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$!';
    let pwd = '';
    for (let i = 0; i < 10; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
    setUserForm(f => ({ ...f, tempPassword: pwd }));
  }

  function openEditUser(user: CRMUser) {
    setEditingUser(user);
    setEditForm({ full_name: user.full_name || '', role: user.role, brand: user.brand || '1Tech Academy', department: user.department || '', is_active: user.is_active });
    setEditErrors({});
    setShowEditModal(true);
  }

  function openDeleteUser(user: CRMUser) {
    setDeletingUser(user);
    setShowDeleteConfirm(true);
  }

  function openUserDetails(user: CRMUser) {
    setSelectedUser(user);
    setShowUserDetails(true);
    setShowGeneratedPassword(false);
  }

  function openResetPassword(user: CRMUser) {
    setResetUser(user);
    setResetPassword('');
    setResetError('');
    setShowResetModal(true);
  }

  function generateResetPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$!';
    let pwd = '';
    for (let i = 0; i < 10; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
    setResetPassword(pwd);
    setResetError('');
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetUser) return;
    if (resetPassword.trim().length < 8) {
      setResetError('Password must be at least 8 characters');
      return;
    }
    setResetError('');
    setResetLoading(true);
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        setResetError('Your session has expired. Please sign in again.');
        return;
      }
      const res = await fetch('/api/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: resetUser.id, newPassword: resetPassword.trim(), accessToken }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setResetError(json.error || 'Failed to reset password');
        return;
      }
      addToast(`Password reset for "${resetUser.full_name || resetUser.email}". Share the new temporary password with them.`);
      setShowResetModal(false);
      setResetUser(null);
      setResetPassword('');
      await loadCRMUsers();
    } catch {
      setResetError('Network error. Please try again.');
    } finally {
      setResetLoading(false);
    }
  }

  async function handleEditUser(e: React.FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!editForm.full_name.trim()) errors.full_name = 'Name is required';
    if (!editForm.role) errors.role = 'Role is required';
    if (!editForm.brand) errors.brand = 'Brand is required';
    if (Object.keys(errors).length > 0) { setEditErrors(errors); return; }
    setEditErrors({});
    setEditSaving(true);
    try {
      const supabase = createClient();
      const prevRole = editingUser!.role;
      const prevActive = editingUser!.is_active;
      const { error } = await supabase
        .from('user_profiles')
        .update({ full_name: editForm.full_name.trim(), role: editForm.role, brand: editForm.brand, department: editForm.department || null, is_active: editForm.is_active })
        .eq('id', editingUser!.id);
      if (error) {
        addToast('Failed to update user: ' + error.message, 'error');
      } else {
        // Role changes, activation changes and profile updates are recorded
        // automatically by the database audit trigger on user_profiles.
        addToast(`User "${editForm.full_name}" updated successfully`);
        setShowEditModal(false);
        setEditingUser(null);
        await loadCRMUsers();
      }
    } catch {
      addToast('Network error. Please try again.', 'error');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleDeleteUser() {
    if (!deletingUser) return;
    setDeleteLoading(true);
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const res = await fetch('/api/create-user', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: deletingUser.id, accessToken }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        await supabase.from('user_profiles').update({ is_active: false }).eq('id', deletingUser.id);
        addToast(`User "${deletingUser.full_name || deletingUser.email}" deactivated`);
      } else {
        // Account deletion is recorded by the API with the acting admin.
        addToast(`User "${deletingUser.full_name || deletingUser.email}" deleted successfully`);
      }
      setShowDeleteConfirm(false);
      setDeletingUser(null);
      await loadCRMUsers();
    } catch {
      addToast('Failed to delete user. Please try again.', 'error');
    } finally {
      setDeleteLoading(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const errors = validateUserForm();
    if (Object.keys(errors).length > 0) { setUserFormErrors(errors); return; }
    setUserFormErrors({});
    setCreatingUser(true);

    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const res = await fetch('/api/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...userForm, accessToken }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        addToast(json.error || 'Failed to create user account', 'error');
      } else {
        // Account creation is recorded by the API with the acting admin.
        addToast(`User account for "${userForm.username}" created successfully`);
        setShowUserModal(false);
        setUserForm({ username: '', email: '', tempPassword: '', role: 'Customer Support', brand: '1Tech Academy', department: '' });
        await loadCRMUsers();
      }
    } catch {
      addToast('Network error. Please try again.', 'error');
    } finally {
      setCreatingUser(false);
    }
  }

  // Filtered contacts view (from user_profiles) — search by name or email
  const filteredContacts = crmUsers.filter(u => {
    const matchSearch =
      (u.full_name || '').toLowerCase().includes(contactSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(contactSearch.toLowerCase());
    return matchSearch;
  });

  // Pagination calculations for Users tab
  const totalUsers = filteredContacts.length;
  const totalPages = Math.max(1, Math.ceil(totalUsers / USERS_PER_PAGE));
  const safeUsersPage = Math.min(usersPage, totalPages);
  const paginatedUsers = filteredContacts.slice((safeUsersPage - 1) * USERS_PER_PAGE, safeUsersPage * USERS_PER_PAGE);
  const viewedEnd = Math.min(safeUsersPage * USERS_PER_PAGE, totalUsers);

  // Pagination calculations for User Management tab
  const totalMgmtUsers = crmUsers.length;
  const totalMgmtPages = Math.max(1, Math.ceil(totalMgmtUsers / USERS_PER_PAGE));
  const safeMgmtPage = Math.min(mgmtPage, totalMgmtPages);
  const paginatedMgmtUsers = crmUsers.slice((safeMgmtPage - 1) * USERS_PER_PAGE, safeMgmtPage * USERS_PER_PAGE);
  const mgmtViewedEnd = Math.min(safeMgmtPage * USERS_PER_PAGE, totalMgmtUsers);

  // Reset to page 1 when search changes
  useEffect(() => {
    setUsersPage(1);
  }, [contactSearch]);

  // Reset mgmt page when users change
  useEffect(() => {
    setMgmtPage(1);
  }, [crmUsers.length]);

  function getPasswordStatus(user: CRMUser): { label: string; className: string } {
    if (user.is_temp_password) {
      return { label: 'Reset Required', className: 'bg-amber-100 text-amber-700' };
    }
    return { label: 'Set', className: 'bg-green-100 text-green-700' };
  }

  // Access guard — CRM Admin and System Admin can view this page
  if (!hasAccess) {
    return (
      <AppLayout currentPath="/contacts">
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
            <Icon name="ShieldExclamationIcon" size={32} className="text-red-600" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Access Restricted</h2>
          <p className="text-sm text-muted-foreground text-center max-w-sm">
            The Account Management module is only accessible to CRM Admins. Please contact your system administrator if you need access.
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout currentPath="/contacts">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Account Management</h1>
          </div>
        </div>

        {/* ─── USERS (READ-ONLY) TAB ─── */}
        {activeTab === 'contacts' && (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Accounts', value: crmUsers.length.toString(), icon: 'UsersIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
                { label: 'Active', value: crmUsers.filter(u => u.is_active).length.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Inactive', value: crmUsers.filter(u => !u.is_active).length.toString(), icon: 'XCircleIcon', color: 'bg-gray-50 border-gray-200 text-gray-600' },
                { label: 'Temp Password', value: crmUsers.filter(u => u.is_temp_password).length.toString(), icon: 'KeyIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
              ].map(stat => (
                <div key={stat.label} className={`card border ${stat.color} p-4`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                      <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                      <p className="text-xl font-bold text-foreground">{usersLoading ? '– –' : stat.value}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Search + Table */}
            <div className="card border border-border">
              <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold text-foreground">All Admin-Created Accounts</h2>
                <div className="relative">
                  <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search by name or email..."
                    value={contactSearch}
                    onChange={e => setContactSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-52"
                  />
                </div>
              </div>
              {usersLoading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading accounts...</div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Full Name</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Username</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Password Status</th>
                          <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Department</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {paginatedUsers.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted-foreground">
                              {crmUsers.length === 0
                                ? (isViewOnly ? 'No accounts have been created yet.' : 'No accounts have been created yet. Use the User Management tab to create accounts.') : 'No accounts match your search.'}
                            </td>
                          </tr>
                        ) : paginatedUsers.map(u => {
                          const pwStatus = getPasswordStatus(u);
                          return (
                            <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-4 py-3">
                                <button
                                  onClick={() => openUserDetails(u)}
                                  className="flex items-center gap-2.5 group text-left"
                                >
                                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                                    {(u.full_name || u.email).charAt(0).toUpperCase()}
                                  </div>
                                  <span className="font-medium text-primary underline-offset-2 group-hover:underline cursor-pointer">
                                    {u.full_name || '—'}
                                  </span>
                                </button>
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${pwStatus.className}`}>
                                  {pwStatus.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-muted-foreground text-xs">{u.department || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {totalUsers > 0 && (
                    <div className="px-4 py-3 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                      <p className="text-sm text-muted-foreground">
                        <span className="font-semibold text-foreground">{viewedEnd}</span> of <span className="font-semibold text-foreground">{totalUsers}</span> users
                      </p>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setUsersPage(p => Math.max(1, p - 1))}
                          disabled={safeUsersPage === 1}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Icon name="ChevronLeftIcon" size={13} />
                          Previous
                        </button>
                        {/* Page numbers */}
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                          <button
                            key={page}
                            onClick={() => setUsersPage(page)}
                            className={`w-8 h-8 text-xs font-medium rounded-lg border transition-colors ${
                              page === safeUsersPage
                                ? 'bg-primary text-white border-primary' :'border-border bg-background hover:bg-muted text-foreground'
                            }`}
                          >
                            {page}
                          </button>
                        ))}
                        <button
                          onClick={() => setUsersPage(p => Math.min(totalPages, p + 1))}
                          disabled={safeUsersPage === totalPages}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Next
                          <Icon name="ChevronRightIcon" size={13} />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {/* ─── USER MANAGEMENT TAB ─── */}
        {activeTab === 'user-management' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">CRM User Accounts</h2>
                <p className="text-sm text-muted-foreground mt-0.5">Create and manage user accounts for the CRM platform</p>
              </div>
              <button
                onClick={() => { setShowUserModal(true); setUserFormErrors({}); }}
                className="btn-primary text-xs gap-1.5"
              >
                <Icon name="UserPlusIcon" size={15} />
                Create New User
              </button>
            </div>

            {/* Account Hierarchy */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Icon name="UsersIcon" size={18} className="text-primary" />
                <h3 className="text-base font-bold text-foreground">Account Hierarchy</h3>
              </div>

              {/* Hierarchy tree diagram */}
              <div className="p-4 border border-border rounded-xl bg-card overflow-x-auto">
                {/* Root: CRM Admin */}
                <div className="flex flex-col items-center">
                  <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-purple-100 border border-purple-300 shadow-sm">
                    <Icon name="ShieldCheckIcon" size={18} className="text-purple-600" />
                    <span className="text-sm font-bold text-purple-800">CRM Admin</span>
                  </div>

                  {/* Connector line down from root */}
                  <div className="w-px h-6 bg-border" />

                  {/* Horizontal bar spanning all L2 nodes */}
                  <div className="relative flex items-start justify-center gap-0">
                    {/* Top horizontal line */}
                    <div className="absolute top-0 left-[calc(10%+1px)] right-[calc(10%+1px)] h-px bg-border" />

                    {/* L2 nodes */}
                    {[
                      { title: 'Head of Digital Media', icon: 'MegaphoneIcon', bg: 'bg-amber-50', border: 'border-amber-300', iconColor: 'text-amber-600', textColor: 'text-amber-800', subs: ['Digital Marketing', 'Social Media Manager'], subBg: 'bg-amber-50/70', subBorder: 'border-amber-200', subDot: 'bg-amber-400' },
                      { title: 'Head of Customer Support', icon: 'ChatBubbleLeftRightIcon', bg: 'bg-blue-50', border: 'border-blue-300', iconColor: 'text-blue-600', textColor: 'text-blue-800', subs: ['1Tech Academy Support — Customer Support 1Tech Academy', 'Qwikkie Support — Customer Support Qwikkie'], subBg: 'bg-blue-50/70', subBorder: 'border-blue-200', subDot: 'bg-blue-400' },
                      { title: 'BDM', icon: 'BriefcaseIcon', bg: 'bg-green-50', border: 'border-green-300', iconColor: 'text-green-600', textColor: 'text-green-800', subs: ['BDM Support'], subBg: 'bg-green-50/70', subBorder: 'border-green-200', subDot: 'bg-green-400' },
                      { title: 'System Admin', icon: 'CogIcon', bg: 'bg-gray-50', border: 'border-gray-300', iconColor: 'text-gray-600', textColor: 'text-gray-800', subs: [], subBg: '', subBorder: '', subDot: '' },
                    ].map((node) => (
                      <div key={node.title} className="flex flex-col items-center px-2 pt-0 min-w-[120px]">
                        {/* Vertical connector from top bar to node */}
                        <div className="w-px h-6 bg-border" />
                        {/* L2 node */}
                        <div className={`flex flex-col items-center gap-1 px-3 py-2 rounded-lg border ${node.bg} ${node.border} shadow-sm w-full`}>
                          <Icon name={node.icon as Parameters<typeof Icon>[0]['name']} size={16} className={node.iconColor} />
                          <span className={`text-[11px] font-semibold ${node.textColor} text-center leading-tight`}>{node.title}</span>
                        </div>
                        {/* Sub-roles */}
                        {node.subs.length > 0 && (
                          <>
                            <div className="w-px h-4 bg-border" />
                            <div className="flex flex-col items-center gap-1.5 w-full">
                              {node.subs.map((sub, i) => (
                                <div key={sub} className="flex flex-col items-center w-full">
                                  {i > 0 && <div className="w-px h-1.5 bg-border" />}
                                  <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border ${node.subBg} ${node.subBorder} w-full`}>
                                    <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${node.subDot}`} />
                                    <span className="text-[11px] font-medium text-foreground leading-tight">{sub}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Users table */}
            <div className="card border border-border">
              <div className="p-4 border-b border-border">
                <h3 className="font-semibold text-foreground">All CRM Users ({crmUsers.length})</h3>
              </div>
              {usersLoading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading users...</div>
              ) : (
                <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Name</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Email</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Role</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Department</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Brand</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Password</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {crmUsers.length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">No users found. Create the first user account above.</td></tr>
                      ) : paginatedMgmtUsers.map(u => (
                        <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">
                                {(u.full_name || u.email).charAt(0).toUpperCase()}
                              </div>
                              <span className="font-medium text-foreground">{u.full_name || '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${roleColors[u.role] || 'bg-gray-100 text-gray-700'}`}>{u.role}</span>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground text-xs">{u.department || '—'}</td>
                          <td className="px-4 py-3 text-muted-foreground">{u.brand || '—'}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                              {u.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {u.is_temp_password ? (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">Temp Password</span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Changed</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => openEditUser(u)}
                                className="p-1.5 rounded-md hover:bg-blue-50 text-blue-600 transition-colors"
                                title="Edit user"
                              >
                                <Icon name="PencilSquareIcon" size={15} />
                              </button>
                              {isSystemAdmin && (
                                <button
                                  onClick={() => openResetPassword(u)}
                                  className="p-1.5 rounded-md hover:bg-amber-50 text-amber-600 transition-colors"
                                  title="Reset password"
                                >
                                  <Icon name="KeyIcon" size={15} />
                                </button>
                              )}
                              <button
                                onClick={() => openDeleteUser(u)}
                                className="p-1.5 rounded-md hover:bg-red-50 text-red-600 transition-colors"
                                title="Delete user"
                              >
                                <Icon name="TrashIcon" size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* User Management Pagination */}
                {totalMgmtUsers > 0 && (
                  <div className="px-4 py-3 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                    <p className="text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">{mgmtViewedEnd}</span> of <span className="font-semibold text-foreground">{totalMgmtUsers}</span> users
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setMgmtPage(p => Math.max(1, p - 1))}
                        disabled={safeMgmtPage === 1}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Icon name="ChevronLeftIcon" size={13} />
                        Previous
                      </button>
                      {Array.from({ length: totalMgmtPages }, (_, i) => i + 1).map(page => (
                        <button
                          key={page}
                          onClick={() => setMgmtPage(page)}
                          className={`w-8 h-8 text-xs font-medium rounded-lg border transition-colors ${
                            page === safeMgmtPage
                              ? 'bg-primary text-white border-primary' : 'border-border bg-background hover:bg-muted text-foreground'
                          }`}
                        >
                          {page}
                        </button>
                      ))}
                      <button
                        onClick={() => setMgmtPage(p => Math.min(totalMgmtPages, p + 1))}
                        disabled={safeMgmtPage === totalMgmtPages}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Next
                        <Icon name="ChevronRightIcon" size={13} />
                      </button>
                    </div>
                  </div>
                )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ─── USER DETAILS MODAL (READ-ONLY) ─── */}
      {showUserDetails && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30" onClick={() => setShowUserDetails(false)}>
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-lg font-bold text-primary">
                  {(selectedUser.full_name || selectedUser.email).charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">{selectedUser.full_name || '—'}</h2>
                  <p className="text-xs text-muted-foreground">{selectedUser.email}</p>
                </div>
              </div>
              <button onClick={() => setShowUserDetails(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>

            {/* Read-only badge */}
            <div className="flex items-center gap-1.5 mb-5 px-3 py-1.5 bg-muted rounded-lg w-fit">
              <Icon name="EyeIcon" size={13} className="text-muted-foreground" />
              <span className="text-xs text-muted-foreground font-medium">Read-only view</span>
            </div>

            {/* Details grid */}
            <div className="space-y-3">
              {/* Role */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Role</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${roleColors[selectedUser.role] || 'bg-gray-100 text-gray-700'}`}>
                  {selectedUser.role}
                </span>
              </div>

              {/* Brand */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Brand</span>
                <span className="text-sm text-foreground font-medium">{selectedUser.brand || '—'}</span>
              </div>

              {/* Department */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Department</span>
                <span className="text-sm text-foreground">{selectedUser.department || '—'}</span>
              </div>

              {/* Status */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${selectedUser.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                  {selectedUser.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>

              {/* Password Status */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Password Status</span>
                {selectedUser.is_temp_password ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">Reset Required</span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Set</span>
                )}
              </div>

              {/* Generated Password */}
              {selectedUser.generated_password && (
                <div className="flex items-center justify-between py-2.5 border-b border-border">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Generated Password</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-mono text-foreground">
                      {showGeneratedPassword ? selectedUser.generated_password : '••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowGeneratedPassword(v => !v)}
                      className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      title={showGeneratedPassword ? 'Hide password' : 'Show password'}
                    >
                      <Icon name={showGeneratedPassword ? 'EyeSlashIcon' : 'EyeIcon'} size={14} />
                    </button>
                  </div>
                </div>
              )}

              {/* Account Created */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Account Created</span>
                <span className="text-sm text-foreground">
                  {selectedUser.created_at
                    ? new Date(selectedUser.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '—'}
                </span>
              </div>

              {/* User ID */}
              <div className="flex items-center justify-between py-2.5">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">User ID</span>
                <span className="text-xs text-muted-foreground font-mono truncate max-w-[180px]">{selectedUser.id}</span>
              </div>
            </div>

            {/* Footer note */}
            <div className="mt-5 pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground text-center">
                {isViewOnly
                  ? 'You have view-only access to this module.'
                  : <>To edit this user&apos;s details, go to the <span className="font-semibold text-foreground">User Management</span> tab.</>
                }
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ─── CREATE USER MODAL ─── */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-foreground">Create New User Account</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Admin-only · User will receive a temporary password</p>
              </div>
              <button onClick={() => setShowUserModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Full Name / Username *</label>
                <input
                  value={userForm.username}
                  onChange={e => setUserForm(f => ({ ...f, username: e.target.value }))}
                  placeholder="e.g. Chidinma Eze"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${userFormErrors.username ? 'border-red-400' : 'border-border'}`}
                />
                {userFormErrors.username && <p className="text-xs text-red-600 mt-1">{userFormErrors.username}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Work Email *</label>
                <input
                  type="email"
                  value={userForm.email}
                  onChange={e => setUserForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="user@1techlink.ng"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${userFormErrors.email ? 'border-red-400' : 'border-border'}`}
                />
                {userFormErrors.email && <p className="text-xs text-red-600 mt-1">{userFormErrors.email}</p>}
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-muted-foreground">Temporary Password *</label>
                  <button
                    type="button"
                    onClick={generateTempPassword}
                    className="text-xs text-primary font-medium hover:underline flex items-center gap-1"
                  >
                    <Icon name="ArrowPathIcon" size={12} />
                    Generate
                  </button>
                </div>
                <input
                  type="text"
                  value={userForm.tempPassword}
                  onChange={e => setUserForm(f => ({ ...f, tempPassword: e.target.value }))}
                  placeholder="Min. 8 characters"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary font-mono ${userFormErrors.tempPassword ? 'border-red-400' : 'border-border'}`}
                />
                {userFormErrors.tempPassword && <p className="text-xs text-red-600 mt-1">{userFormErrors.tempPassword}</p>}
                <p className="text-xs text-muted-foreground mt-1">Share this password with the user. They should change it after first login.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Assign Role *</label>
                <select
                  value={userForm.role}
                  onChange={e => {
                    const role = e.target.value as UserRole;
                    setUserForm(f => ({ ...f, role, brand: ROLE_FIXED_BRAND[role] || f.brand }));
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${userFormErrors.role ? 'border-red-400' : 'border-border'}`}
                >
                  {CRM_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                {userFormErrors.role && <p className="text-xs text-red-600 mt-1">{userFormErrors.role}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Department</label>
                <select
                  value={userForm.department}
                  onChange={e => setUserForm(f => ({ ...f, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">— No Department —</option>
                  {ALL_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <p className="text-xs text-muted-foreground mt-1">Department controls which agents/data this user can see in Agent Performance, Analytics, and Activity Log.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand Access *</label>
                <div className="flex flex-wrap items-center gap-2">
                  {allBrands.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => setUserForm(f => ({ ...f, brand: brand as BrandView }))}
                      className={`flex-1 min-w-[80px] py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        userForm.brand === brand
                          ? brand === '1Tech Academy' ? 'bg-purple-600 text-white border-purple-600' : 'bg-orange-500 text-white border-orange-500' :'border-border text-muted-foreground hover:border-primary'
                      }`}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
                {userFormErrors.brand && <p className="text-xs text-red-600 mt-1">{userFormErrors.brand}</p>}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowUserModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={creatingUser} className="flex-1 btn-primary text-sm">
                  {creatingUser ? (
                    <><Icon name="ArrowPathIcon" size={14} className="animate-spin" /> Creating...</>
                  ) : (
                    <><Icon name="UserPlusIcon" size={14} /> Create Account</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── EDIT USER MODAL ─── */}
      {showEditModal && editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-foreground">Edit User Account</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{editingUser.email}</p>
              </div>
              <button onClick={() => { setShowEditModal(false); setEditingUser(null); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleEditUser} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Full Name *</label>
                <input
                  value={editForm.full_name}
                  onChange={e => setEditForm(f => ({ ...f, full_name: e.target.value }))}
                  placeholder="Full name"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${editErrors.full_name ? 'border-red-400' : 'border-border'}`}
                />
                {editErrors.full_name && <p className="text-xs text-red-600 mt-1">{editErrors.full_name}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Role *</label>
                <select
                  value={editForm.role}
                  onChange={e => {
                    const role = e.target.value as UserRole;
                    setEditForm(f => ({ ...f, role, brand: ROLE_FIXED_BRAND[role] || f.brand }));
                  }}
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${editErrors.role ? 'border-red-400' : 'border-border'}`}
                >
                  {CRM_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                {editErrors.role && <p className="text-xs text-red-600 mt-1">{editErrors.role}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Department</label>
                <select
                  value={editForm.department}
                  onChange={e => setEditForm(f => ({ ...f, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">— No Department —</option>
                  {ALL_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand Access *</label>
                <div className="flex flex-wrap items-center gap-2">
                  {allBrands.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => setEditForm(f => ({ ...f, brand }))}
                      className={`flex-1 min-w-[80px] py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        editForm.brand === brand
                          ? brand === '1Tech Academy' ? 'bg-purple-600 text-white border-purple-600' : 'bg-orange-500 text-white border-orange-500' :'border-border text-muted-foreground hover:border-primary'
                      }`}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
                {editErrors.brand && <p className="text-xs text-red-600 mt-1">{editErrors.brand}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Account Status</label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditForm(f => ({ ...f, is_active: true }))}
                    className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${editForm.is_active ? 'bg-green-600 text-white border-green-600' : 'border-border text-muted-foreground hover:border-primary'}`}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditForm(f => ({ ...f, is_active: false }))}
                    className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${!editForm.is_active ? 'bg-gray-500 text-white border-gray-500' : 'border-border text-muted-foreground hover:border-primary'}`}
                  >
                    Inactive
                  </button>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowEditModal(false); setEditingUser(null); }} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={editSaving} className="flex-1 btn-primary text-sm">
                  {editSaving ? <><Icon name="ArrowPathIcon" size={14} className="animate-spin" /> Saving...</> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── RESET PASSWORD MODAL (System Admin) ─── */}
      {showResetModal && resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-foreground">Reset Password</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{resetUser.full_name || resetUser.email} · {resetUser.email}</p>
              </div>
              <button onClick={() => { setShowResetModal(false); setResetUser(null); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-muted-foreground">New Temporary Password *</label>
                  <button
                    type="button"
                    onClick={generateResetPassword}
                    className="text-xs text-primary font-medium hover:underline flex items-center gap-1"
                  >
                    <Icon name="ArrowPathIcon" size={12} />
                    Generate
                  </button>
                </div>
                <input
                  type="text"
                  value={resetPassword}
                  onChange={e => { setResetPassword(e.target.value); setResetError(''); }}
                  placeholder="Min. 8 characters"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary font-mono ${resetError ? 'border-red-400' : 'border-border'}`}
                />
                {resetError && <p className="text-xs text-red-600 mt-1">{resetError}</p>}
                <p className="text-xs text-muted-foreground mt-1">The user will be required to change this password after signing in. This action is recorded in the User Log.</p>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowResetModal(false); setResetUser(null); }} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={resetLoading} className="flex-1 btn-primary text-sm">
                  {resetLoading ? (
                    <><Icon name="ArrowPathIcon" size={14} className="animate-spin" /> Resetting...</>
                  ) : (
                    <><Icon name="KeyIcon" size={14} /> Reset Password</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── DELETE CONFIRM MODAL ─── */}
      {showDeleteConfirm && deletingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex flex-col items-center text-center gap-3 mb-5">
              <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center">
                <Icon name="TrashIcon" size={22} className="text-red-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">Delete User Account</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Are you sure you want to delete <span className="font-semibold text-foreground">{deletingUser.full_name || deletingUser.email}</span>? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setShowDeleteConfirm(false); setDeletingUser(null); }}
                className="flex-1 btn-secondary text-sm"
                disabled={deleteLoading}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteUser}
                disabled={deleteLoading}
                className="flex-1 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {deleteLoading ? <><Icon name="ArrowPathIcon" size={14} className="animate-spin inline mr-1" />Deleting...</> : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}