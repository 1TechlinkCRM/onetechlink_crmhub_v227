'use client';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';
import { useRouter } from 'next/navigation';

type ActionType = 'all' | 'logged_in' | 'logged_out' | 'account_created' | 'password_reset' | 'password_changed' | 'account_deleted' | 'role_changed' | 'account_deactivated' | 'account_reactivated' | 'profile_updated';

interface LogRow {
  id: string;
  action_type: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  performed_by_name: string | null;
  performed_by_email: string | null;
  target_user_id: string | null;
  target_user_name: string | null;
  target_user_email: string | null;
  details: Record<string, unknown> | string | null;
  created_at: string;
}

const ACTION_META: Record<string, { label: string; icon: string; color: string; bg: string }> = {
  logged_in:          { label: 'Logged In',          icon: 'ArrowRightOnRectangleIcon', color: 'text-emerald-600', bg: 'bg-emerald-50' },
  logged_out:         { label: 'Logged Out',         icon: 'ArrowLeftOnRectangleIcon',  color: 'text-slate-600',   bg: 'bg-slate-100'  },
  account_created:    { label: 'Account Created',    icon: 'UserPlusIcon',          color: 'text-green-600',  bg: 'bg-green-50'  },
  password_reset:     { label: 'Password Reset',     icon: 'KeyIcon',               color: 'text-amber-600',  bg: 'bg-amber-50'  },
  password_changed:   { label: 'Password Changed',   icon: 'LockClosedIcon',        color: 'text-orange-600', bg: 'bg-orange-50' },
  account_deleted:    { label: 'Account Deleted',    icon: 'TrashIcon',             color: 'text-red-600',    bg: 'bg-red-50'    },
  role_changed:       { label: 'Role Changed',       icon: 'ArrowPathIcon',         color: 'text-blue-600',   bg: 'bg-blue-50'   },
  brand_access_changed: { label: 'Brand Access Changed', icon: 'BuildingOfficeIcon', color: 'text-indigo-600', bg: 'bg-indigo-50' },
  account_deactivated:{ label: 'Account Deactivated',icon: 'UserMinusIcon',         color: 'text-red-600',    bg: 'bg-red-50'    },
  account_reactivated:{ label: 'Account Reactivated',icon: 'UserCircleIcon',        color: 'text-green-600',  bg: 'bg-green-50'  },
  profile_updated:    { label: 'Profile Updated',    icon: 'PencilSquareIcon',      color: 'text-sky-600',    bg: 'bg-sky-50'    },
};

const ACTION_FILTER_OPTIONS: { value: ActionType; label: string }[] = [
  { value: 'all',                label: 'All Actions'        },
  { value: 'logged_in',          label: 'Logged In'          },
  { value: 'logged_out',         label: 'Logged Out'         },
  { value: 'account_created',    label: 'Account Created'    },
  { value: 'password_reset',     label: 'Password Reset'     },
  { value: 'password_changed',   label: 'Password Changed'   },
  { value: 'account_deleted',    label: 'Account Deleted'    },
  { value: 'role_changed',       label: 'Role Changed'       },
  { value: 'account_deactivated',label: 'Account Deactivated'},
  { value: 'account_reactivated',label: 'Account Reactivated'},
  { value: 'profile_updated',    label: 'Profile Updated'    },
];

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function timeAgo(iso: string, now: number) {
  const diff = now - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function detailMessage(log: LogRow): string {
  const d = log.details;
  if (!d) return '';
  if (typeof d === 'string') return d;
  const msg = (d as Record<string, unknown>).message;
  return typeof msg === 'string' ? msg : '';
}

function performerName(log: LogRow): string {
  return log.performed_by_name || log.actor_name || 'System';
}

function performerEmail(log: LogRow): string {
  return log.performed_by_email || '';
}

export default function SystemAdminUserLogPage() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<ActionType>('all');
  const [logPage, setLogPage] = useState(1);
  const [now, setNow] = useState(0);
  const [live, setLive] = useState(false);
  const LOG_PER_PAGE = 8;
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    const role = crmStore.currentUser.role;
    if (role && role !== 'System Admin') {
      router.replace('/crm-dashboard');
    }
  }, [router]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const fetchLogs = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('account_activity_log')
      .select('id, action_type, actor_id, actor_name, actor_role, performed_by_name, performed_by_email, target_user_id, target_user_name, target_user_email, details, created_at')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      if (!silent) {
        setLoadError(error.message);
        setLogs([]);
      }
    } else {
      setLogs((data || []) as LogRow[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchLogs();

    const channel = supabase
      .channel('user-log-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'account_activity_log' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new as LogRow;
          setLogs((prev) => (prev.some((l) => l.id === row.id) ? prev : [row, ...prev]));
        } else if (payload.eventType === 'UPDATE') {
          const row = payload.new as LogRow;
          setLogs((prev) => prev.map((l) => (l.id === row.id ? row : l)));
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as { id?: string })?.id;
          if (oldId) setLogs((prev) => prev.filter((l) => l.id !== oldId));
        }
      })
      .subscribe((status) => {
        const isLive = status === 'SUBSCRIBED';
        setLive(isLive);
        // Re-fetch after (re)connecting so nothing missed while offline is lost
        if (isLive) fetchLogs(true);
      });

    const resync = () => { if (document.visibilityState === 'visible') fetchLogs(true); };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);
    // Safety net: periodic reconciliation with the database
    const poll = setInterval(resync, 30000);

    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [fetchLogs, supabase]);

  const filtered = logs.filter((log) => {
    const matchesAction = actionFilter === 'all' || log.action_type === actionFilter;
    const q = search.toLowerCase();
    const matchesSearch = !q
      || log.target_user_email?.toLowerCase().includes(q)
      || log.target_user_name?.toLowerCase().includes(q)
      || performerName(log).toLowerCase().includes(q)
      || performerEmail(log).toLowerCase().includes(q)
      || detailMessage(log).toLowerCase().includes(q)
      || log.action_type?.toLowerCase().includes(q);
    return matchesAction && matchesSearch;
  });

  // Pagination calculations
  const totalFiltered = filtered.length;
  const totalLogPages = Math.max(1, Math.ceil(totalFiltered / LOG_PER_PAGE));
  const safeLogPage = Math.min(logPage, totalLogPages);
  const paginatedLogs = filtered.slice((safeLogPage - 1) * LOG_PER_PAGE, safeLogPage * LOG_PER_PAGE);
  const logViewedEnd = Math.min(safeLogPage * LOG_PER_PAGE, totalFiltered);

  // Reset to page 1 when filters change
  useEffect(() => {
    setLogPage(1);
  }, [search, actionFilter]);

  const summaryStats = {
    total: logs.length,
    roleChanges: logs.filter((l) => l.action_type === 'role_changed').length,
    passwordResets: logs.filter((l) => l.action_type === 'password_reset' || l.action_type === 'password_changed').length,
    deleted: logs.filter((l) => l.action_type === 'account_deleted').length,
  };

  return (
    <AppLayout>
      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">User Log</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Who did what, to whom, and when — role changes, password resets, deletions, deactivations and profile updates</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${live ? 'bg-green-50 border-green-200 text-green-700' : 'bg-gray-50 border-gray-200 text-gray-500'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
              {live ? 'Live' : 'Reconnecting…'}
            </span>
            <button
              onClick={() => fetchLogs()}
              className="btn-ghost text-xs flex items-center gap-1.5 px-3 py-2"
            >
              <Icon name="ArrowPathIcon" size={14} />
              Refresh
            </button>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200">
              <Icon name="ShieldCheckIcon" size={14} className="text-red-600" />
              <span className="text-xs font-semibold text-red-700">System Admin</span>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total Events', value: summaryStats.total, icon: 'ClipboardDocumentListIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Role Changes', value: summaryStats.roleChanges, icon: 'ArrowPathIcon', color: 'text-indigo-600', bg: 'bg-indigo-50' },
            { label: 'Password Resets', value: summaryStats.passwordResets, icon: 'KeyIcon', color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Accounts Deleted', value: summaryStats.deleted, icon: 'TrashIcon', color: 'text-red-600', bg: 'bg-red-50' },
          ].map((card) => (
            <div key={card.label} className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${card.bg} flex items-center justify-center flex-shrink-0`}>
                <Icon name={card.icon as Parameters<typeof Icon>[0]['name']} size={18} className={card.color} />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{loading ? '—' : card.value}</p>
                <p className="text-xs text-muted-foreground">{card.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-card border border-border rounded-xl p-4 flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Icon name="MagnifyingGlassIcon" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by user, email, action…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-9 py-2 text-sm"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as ActionType)}
            className="input-field py-2 text-sm w-auto min-w-[160px]"
          >
            {ACTION_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          {(search || actionFilter !== 'all') && (
            <button
              onClick={() => { setSearch(''); setActionFilter('all'); }}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              <Icon name="XMarkIcon" size={14} /> Clear
            </button>
          )}
          <span className="text-xs text-muted-foreground ml-auto">{totalFiltered} event{totalFiltered !== 1 ? 's' : ''}</span>
        </div>

        {/* Log Table */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1,2,3,4,5,6].map(i => <div key={i} className="h-14 bg-muted rounded animate-pulse" />)}
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <p className="text-sm font-medium text-red-600">Could not load the user log</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
                <Icon name="ClipboardDocumentListIcon" size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground">No log entries found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {logs.length === 0
                  ? 'Account actions will appear here as they happen.' :'Try adjusting your search or filter'}
              </p>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b border-border">
                  <tr>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Performed By</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Affected User</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Action</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Details</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date & Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedLogs.map((log) => {
                    const meta = ACTION_META[log.action_type] || {
                      label: log.action_type.replace(/_/g, ' '),
                      icon: 'InformationCircleIcon',
                      color: 'text-gray-600',
                      bg: 'bg-gray-50',
                    };
                    const message = detailMessage(log);
                    return (
                      <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground text-xs">{performerName(log)}</p>
                          <p className="text-muted-foreground text-xs">{performerEmail(log) || log.actor_role || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground text-xs">{log.target_user_name || '—'}</p>
                          <p className="text-muted-foreground text-xs">{log.target_user_email || '—'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className={`w-7 h-7 rounded-lg ${meta.bg} flex items-center justify-center flex-shrink-0`}>
                              <Icon name={meta.icon as Parameters<typeof Icon>[0]['name']} size={14} className={meta.color} />
                            </div>
                            <span className={`text-xs font-semibold ${meta.color}`}>{meta.label}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-xs text-muted-foreground truncate" title={message}>{message || '—'}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-xs text-foreground">{formatDate(log.created_at)}</p>
                          <p className="text-xs text-muted-foreground">{now ? timeAgo(log.created_at, now) : ''}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            {totalFiltered > 0 && (
              <div className="px-4 py-3 border-t border-border flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">{logViewedEnd}</span> of <span className="font-semibold text-foreground">{totalFiltered}</span> entries
                </p>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setLogPage(p => Math.max(1, p - 1))}
                    disabled={safeLogPage === 1}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Icon name="ChevronLeftIcon" size={13} />
                    Previous
                  </button>
                  {Array.from({ length: totalLogPages }, (_, i) => i + 1).map(page => (
                    <button
                      key={page}
                      onClick={() => setLogPage(page)}
                      className={`w-8 h-8 text-xs font-medium rounded-lg border transition-colors ${
                        page === safeLogPage
                          ? 'bg-primary text-white border-primary' : 'border-border bg-background hover:bg-muted text-foreground'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                  <button
                    onClick={() => setLogPage(p => Math.min(totalLogPages, p + 1))}
                    disabled={safeLogPage === totalLogPages}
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
    </AppLayout>
  );
}
