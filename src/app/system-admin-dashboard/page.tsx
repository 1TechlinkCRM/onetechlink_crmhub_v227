'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';
import { useRouter } from 'next/navigation';

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
  department?: string;
}

interface Metrics {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  newLast7Days: number;
  newLast30Days: number;
}

const ROLE_COLORS: Record<string, string> = {
  'CRM Admin': 'bg-purple-100 text-purple-700',
  'Customer Support': 'bg-blue-100 text-blue-700',
  'BDM': 'bg-green-100 text-green-700',
  'BDM_Academy': 'bg-green-100 text-green-700',
  'BDM_Qwikkie': 'bg-emerald-100 text-emerald-700',
  'BDM_Support': 'bg-teal-100 text-teal-700',
  'Digital Marketing': 'bg-amber-100 text-amber-700',
  'Head of Digital Media': 'bg-rose-100 text-rose-700',
  'Management': 'bg-indigo-100 text-indigo-700',
  'System Admin': 'bg-red-100 text-red-700',
};

export default function SystemAdminDashboardPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({ totalUsers: 0, activeUsers: 0, inactiveUsers: 0, newLast7Days: 0, newLast30Days: 0 });
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    const role = crmStore.currentUser.role;
    if (role && role !== 'System Admin') {
      router.replace('/crm-dashboard');
    }
  }, [router]);

  async function fetchUsers(silent = false) {
    if (!silent) setLoading(true);
    const { data } = await supabase
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (data) {
      setUsers(data);
      const now = new Date();
      const d7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      setMetrics({
        totalUsers: data.length,
        activeUsers: data.filter((u) => u.is_active).length,
        inactiveUsers: data.filter((u) => !u.is_active).length,
        newLast7Days: data.filter((u) => u.created_at && new Date(u.created_at) >= d7).length,
        newLast30Days: data.filter((u) => u.created_at && new Date(u.created_at) >= d30).length,
      });
    }
    if (!silent) setLoading(false);
  }

  useEffect(() => {
    fetchUsers();

    const channel = supabase
      .channel('system-admin-users')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
        fetchUsers(true);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') fetchUsers(true);
      });

    const resync = () => { if (document.visibilityState === 'visible') fetchUsers(true); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    const poll = setInterval(resync, 30000);

    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, []);

  // Role distribution
  const roleCounts: Record<string, number> = {};
  users.forEach((u) => {
    const r = u.role || 'Unknown';
    roleCounts[r] = (roleCounts[r] || 0) + 1;
  });
  const roleEntries = Object.entries(roleCounts).sort((a, b) => b[1] - a[1]);

  const metricCards = [
    { label: 'Total Users', value: metrics.totalUsers, icon: 'UsersIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: 'Active Users', value: metrics.activeUsers, icon: 'UserCircleIcon', color: 'text-green-600', bg: 'bg-green-50' },
    { label: 'Inactive Users', value: metrics.inactiveUsers, icon: 'UserMinusIcon', color: 'text-red-600', bg: 'bg-red-50' },
    { label: 'New (Last 7 Days)', value: metrics.newLast7Days, icon: 'UserPlusIcon', color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: 'New (Last 30 Days)', value: metrics.newLast30Days, icon: 'CalendarDaysIcon', color: 'text-amber-600', bg: 'bg-amber-50' },
  ];

  return (
    <AppLayout>
      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">System Admin Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Account & user administration overview</p>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200">
            <Icon name="ShieldCheckIcon" size={14} className="text-red-600" />
            <span className="text-xs font-semibold text-red-700">System Admin</span>
          </div>
        </div>

        {/* Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {metricCards.map((card) => (
            <div key={card.label} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2">
              <div className={`w-9 h-9 rounded-lg ${card.bg} flex items-center justify-center`}>
                <Icon name={card.icon as Parameters<typeof Icon>[0]['name']} size={18} className={card.color} />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{loading ? '—' : card.value}</p>
                <p className="text-xs text-muted-foreground">{card.label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Role Distribution */}
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
              <Icon name="ChartBarIcon" size={16} className="text-primary" />
              Role Distribution
            </h2>
            {loading ? (
              <div className="space-y-2">{[1,2,3,4].map(i => <div key={i} className="h-8 bg-muted rounded animate-pulse" />)}</div>
            ) : (
              <div className="space-y-2">
                {roleEntries.map(([role, count]) => (
                  <div key={role} className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[role] || 'bg-gray-100 text-gray-700'}`}>{role}</span>
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${metrics.totalUsers > 0 ? (count / metrics.totalUsers) * 100 : 0}%` }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-foreground w-4 text-right">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Users */}
          <div className="lg:col-span-2 bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Icon name="UserPlusIcon" size={16} className="text-primary" />
                Recently Added Users
              </h2>
              <button
                onClick={() => router.push('/contacts?tab=user-management')}
                className="text-xs text-primary font-medium hover:underline flex items-center gap-1"
              >
                Manage Users <Icon name="ArrowRightIcon" size={12} />
              </button>
            </div>
            {loading ? (
              <div className="space-y-3">{[1,2,3,4,5].map(i => <div key={i} className="h-10 bg-muted rounded animate-pulse" />)}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-2 text-xs font-semibold text-muted-foreground">Name</th>
                      <th className="text-left py-2 text-xs font-semibold text-muted-foreground">Email</th>
                      <th className="text-left py-2 text-xs font-semibold text-muted-foreground">Role</th>
                      <th className="text-left py-2 text-xs font-semibold text-muted-foreground">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {users.slice(0, 8).map((u) => (
                      <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                        <td className="py-2 font-medium text-foreground">{u.full_name || '—'}</td>
                        <td className="py-2 text-muted-foreground text-xs">{u.email}</td>
                        <td className="py-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[u.role] || 'bg-gray-100 text-gray-700'}`}>
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {users.length === 0 && (
                  <p className="text-center text-muted-foreground text-sm py-8">No users found</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Quick Links */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            onClick={() => router.push('/contacts?tab=contacts')}
            className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:bg-muted/30 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <Icon name="UsersIcon" size={20} className="text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Users</p>
              <p className="text-xs text-muted-foreground">View all user accounts</p>
            </div>
            <Icon name="ArrowRightIcon" size={16} className="text-muted-foreground ml-auto" />
          </button>
          <button
            onClick={() => router.push('/contacts?tab=user-management')}
            className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:bg-muted/30 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center">
              <Icon name="UserGroupIcon" size={20} className="text-purple-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">User Management</p>
              <p className="text-xs text-muted-foreground">Manage roles & access</p>
            </div>
            <Icon name="ArrowRightIcon" size={16} className="text-muted-foreground ml-auto" />
          </button>
          <button
            onClick={() => router.push('/system-admin-user-log')}
            className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:bg-muted/30 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <Icon name="ClipboardDocumentListIcon" size={20} className="text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">User Log</p>
              <p className="text-xs text-muted-foreground">Account activity history</p>
            </div>
            <Icon name="ArrowRightIcon" size={16} className="text-muted-foreground ml-auto" />
          </button>
        </div>
      </div>
    </AppLayout>
  );
}
