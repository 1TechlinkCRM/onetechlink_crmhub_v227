'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore, CRMActivity } from '@/lib/crmStore';
import { exportToCSV } from '@/lib/supabase/crmService';
import { useAuth } from '@/contexts/AuthContext';
import SupportAgentActivityLog from './components/SupportAgentActivityLog';
import Pagination, { MAX_PAGE_SIZE } from '@/components/Pagination';

const typeColors: Record<string, string> = {
  ticket: 'bg-red-50 text-red-500',
  campaign: 'bg-blue-50 text-blue-500',
  vendor: 'bg-green-50 text-green-600',
  contact: 'bg-purple-50 text-purple-500',
  survey: 'bg-amber-50 text-amber-600',
  project: 'bg-indigo-50 text-indigo-500',
};

const typeLabels: Record<string, string> = {
  ticket: 'Ticket',
  campaign: 'Campaign',
  vendor: 'Vendor',
  contact: 'Contact',
  survey: 'Survey',
  project: 'Project',
};

const typeBadge: Record<string, string> = {
  ticket: 'bg-red-100 text-red-700',
  campaign: 'bg-blue-100 text-blue-700',
  vendor: 'bg-green-100 text-green-700',
  contact: 'bg-purple-100 text-purple-700',
  survey: 'bg-amber-100 text-amber-700',
  project: 'bg-indigo-100 text-indigo-700',
};

// Map activity types to departments for filtering
const activityTypeDeptMap: Record<string, string[]> = {
  campaign: ['Digital Marketing'],
  vendor: ['BDM'],
  contact: ['BDM', 'Customer Care Representative'],
  ticket: ['Support', 'Customer Care Representative'],
  survey: ['Digital Marketing', 'Management'],
  project: ['Management'],
};

// Map role to department for BDM sub-roles
function getEffectiveDepartment(role: string, userDepartment: string | null, bdmAccount?: string): string | null {
  if (role === 'BDM_Academy' || role === 'BDM_Qwikkie' || role === 'BDM') return 'BDM';
  if (role === 'Customer Support' || role === 'Head of Customer Support') return 'Customer Care Representative';
  return userDepartment;
}

/**
 * Cross-department activity filter:
 * - Head of Digital Marketing sees: Digital Marketing + Social Media Manager activities
 * - Head of Customer Support sees: Customer Support + Social Media Manager (ticket) activities
 * - BDM sees: BDM Support activities
 * - Each role sees their own department's activities
 */
function filterActivitiesForRole(
  activities: CRMActivity[],
  role: string,
  effectiveDepartment: string | null,
  brandView: string
): CRMActivity[] {
  return activities.filter(a => {
    // Brand filter
    const matchBrand = !a.brand || a.brand === brandView;
    if (!matchBrand) return false;

    // CRM Admin sees everything
    if (role === 'CRM Admin') return true;

    // BDM roles: see vendor and contact activities
    if (role === 'BDM' || role === 'BDM_Academy' || role === 'BDM_Qwikkie') {
      return a.type === 'vendor' || a.type === 'contact';
    }

    // BDM Support: see vendor and contact activities (subset of BDM)
    if (role === 'BDM_Support') {
      return a.type === 'vendor' || a.type === 'contact';
    }

    // Customer Support agents: see only ticket activities in Support dept
    if (role === 'Customer Support') {
      return a.type === 'ticket' && (a.department === 'Support' || a.department === 'Customer Care Representative');
    }

    // Head of Customer Support: sees ALL ticket activities from Support dept
    // + activities from Social Media Manager (ticket type) for cross-dept visibility
    if (role === 'Head of Customer Support') {
      return a.type === 'ticket' && (
        a.department === 'Support' ||
        a.department === 'Customer Care Representative' ||
        a.department === 'Social Media' ||
        a.department === 'Social Media Manager'
      );
    }

    // Social Media Manager: sees only their own activities (ticket type from social media)
    if (role === 'Social Media Manager') {
      return a.type === 'ticket' && (
        a.department === 'Social Media' ||
        a.department === 'Social Media Manager'
      );
    }

    // Head of Digital Marketing: sees Digital Marketing + Social Media Manager activities
    if (role === 'Head of Digital Media') {
      return (
        a.department === 'Digital Marketing' ||
        a.department === 'Social Media' ||
        a.department === 'Social Media Manager'
      );
    }

    // Digital Marketing: sees their own department activities
    if (role === 'Digital Marketing') {
      return a.department === 'Digital Marketing';
    }

    // Management: sees all
    if (role === 'Management') return true;

    // Fallback: filter by department
    if (effectiveDepartment) {
      const allowedDepts = activityTypeDeptMap[a.type] || [];
      if (allowedDepts.length > 0 && !allowedDepts.includes(effectiveDepartment)) return false;
    }
    return true;
  });
}

export default function ActivityLogPage() {
  const { userProfile } = useAuth();
  const currentUser = crmStore.currentUser;
  const isCRMAdmin = currentUser.role === 'CRM Admin';
  const rawDepartment = userProfile?.department || null;
  const effectiveDepartment = getEffectiveDepartment(currentUser.role, rawDepartment, currentUser.bdmAccount);
  const isDeptFiltered = !isCRMAdmin;
  const isHeadOfSupport = userProfile?.role === 'Head of Customer Support' || currentUser.role === 'Head of Customer Support';

  const [activities, setActivities] = useState<CRMActivity[]>([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('All');
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');
  const [page, setPage] = useState(1);

  // Reset to the default state when the module is closed.
  useEffect(() => () => {
    setSearch('');
    setFilterType('All');
    setPage(1);
  }, []);

  useEffect(() => {
    // Initialize brand view on client only to avoid hydration mismatch
    if (currentUser.role === 'BDM_Qwikkie' || currentUser.bdmAccount === 'Qwikkie') {
      setBrandView('Qwikkie');
    }
    // Load initial activities from store (localStorage) on client mount
    setActivities([...crmStore.activities]);

    const unsub = crmStore.subscribe(() => {
      setActivities([...crmStore.activities]);
    });
    return unsub;
  }, []);

  // Filter activities using cross-department role-based logic
  const brandActivities = filterActivitiesForRole(activities, currentUser.role, effectiveDepartment, brandView);

  const filtered = brandActivities.filter(a => {
    const matchSearch = a.message.toLowerCase().includes(search.toLowerCase()) || a.actor.toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'All' || a.type === filterType;
    return matchSearch && matchType;
  });

  const typeCounts = brandActivities.reduce((acc, a) => {
    acc[a.type] = (acc[a.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  useEffect(() => { setPage(1); }, [search, filterType, brandView]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / MAX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * MAX_PAGE_SIZE, safePage * MAX_PAGE_SIZE);

  function handleExport() {
    const rows = filtered.map(a => ({
      'Activity ID': a.id,
      'Type': typeLabels[a.type] || a.type,
      'Message': a.message,
      'Actor': a.actor,
      'Brand': a.brand || brandView,
      'Department': a.department || '—',
      'Time': a.time,
      'Timestamp': new Date(a.timestamp).toLocaleString('en-GB'),
    }));
    exportToCSV(rows, `activity_log_${brandView.replace(' ', '_')}`);
  }

  // Determine dept label for display
  const getDeptLabel = () => {
    if (isCRMAdmin) return 'All Departments';
    if (currentUser.role === 'Head of Customer Support') return 'Customer Support + Social Media';
    if (currentUser.role === 'Head of Digital Media') return 'Digital Marketing + Social Media';
    if (currentUser.role === 'BDM' || currentUser.role === 'BDM_Academy' || currentUser.role === 'BDM_Qwikkie') return 'BDM';
    return effectiveDepartment || 'All';
  };

  const deptLabel = getDeptLabel();

  // Show brand toggle only for CRM Admin and BDM (who can switch between brands)
  const showBrandToggle = isCRMAdmin || currentUser.role === 'BDM' || currentUser.role === 'BDM_Academy' || currentUser.role === 'BDM_Qwikkie';

  // Show cross-dept info banner for HoD roles
  const showCrossDeptBanner = currentUser.role === 'Head of Customer Support' || currentUser.role === 'Head of Digital Media';

  return (
    <AppLayout currentPath="/activity-log">
      {isHeadOfSupport ? (
        <SupportAgentActivityLog />
      ) : (
      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Activity Log</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {brandView} · {isDeptFiltered ? `${deptLabel} activities` : 'All CRM activities in chronological order — live updates'}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Brand Toggle — only for admin and BDM */}
            {showBrandToggle && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-muted-foreground">Brand:</span>
                <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                  {(['1Tech Academy', 'Qwikkie'] as const).map(brand => (
                    <button
                      key={brand}
                      onClick={() => setBrandView(brand)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                        brandView === brand
                          ? brand === '1Tech Academy' ? 'bg-purple-600 text-white' : 'bg-orange-500 text-white' :'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {isDeptFiltered && effectiveDepartment && (
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200">
                Dept: {deptLabel}
              </span>
            )}
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export Log
            </button>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
              <span className="w-2 h-2 rounded-full bg-green-500 sla-critical" />
              <span className="text-xs font-medium text-green-700">Live</span>
            </div>
          </div>
        </div>

        {/* Type summary */}
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {Object.entries(typeLabels).map(([type, label]) => (
            <button
              key={type}
              onClick={() => setFilterType(filterType === type ? 'All' : type)}
              className={`card border p-3 text-center transition-all hover:shadow-sm ${filterType === type ? 'border-primary bg-primary/5' : 'border-border'}`}
            >
              <p className="text-lg font-bold text-foreground">{typeCounts[type] || 0}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">
              {filtered.length} activities · {brandView}{isDeptFiltered ? ` · ${deptLabel}` : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterType} onChange={e => setFilterType(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Types</option>
                {Object.entries(typeLabels).map(([type, label]) => (
                  <option key={type} value={type}>{label}</option>
                ))}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search activities..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-48" />
              </div>
              {(filterType !== 'All' || search) && (
                <button onClick={() => { setFilterType('All'); setSearch(''); }} className="text-xs text-primary font-medium hover:underline">
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Activity list */}
          <div className="divide-y divide-border">
            {filtered.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                No activities found for {brandView}{isDeptFiltered ? ` · ${deptLabel}` : ''}
              </div>
            )}
            {pageRows.map((a) => (
              <div key={a.id} className="flex gap-4 px-4 py-4 hover:bg-muted/30 transition-colors">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${typeColors[a.type]}`}>
                  <Icon name={a.icon as Parameters<typeof Icon>[0]['name']} size={16} className={a.color} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-foreground leading-snug">{a.message}</p>
                    <span className={`badge flex-shrink-0 ${typeBadge[a.type]}`}>{typeLabels[a.type]}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <span className="text-primary text-xs font-bold">{a.actor.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                    </div>
                    <span className="text-xs text-muted-foreground font-medium">{a.actor}</span>
                    <span className="w-1 h-1 rounded-full bg-border inline-block" />
                    <span className="text-xs text-muted-foreground">{a.time}</span>
                    {a.department && (
                      <>
                        <span className="w-1 h-1 rounded-full bg-border inline-block" />
                        <span className="text-xs text-muted-foreground">{a.department}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Pagination page={safePage} total={filtered.length} onPageChange={setPage} />
        </div>
      </div>
      )}
    </AppLayout>
  );
}
