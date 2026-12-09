'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import { createClient } from '@/lib/supabase/client';
import { crmStore } from '@/lib/crmStore';
import { countSystemActivities } from '@/lib/supabase/crmService';
import Icon from '@/components/ui/AppIcon';
import OverviewTab from './components/OverviewTab';
import DepartmentTab, { DeptStats } from './components/DepartmentTab';
import KPIDashboard from './components/KPIDashboard';
import { ActivityTab, ActivityLogItem } from './components/AnalyticsActivityTabs';

// ─── Department config ────────────────────────────────────────────────────────
// System Admin serves both brands, so it appears under every brand selection.
const DEPARTMENTS: { key: string; name: string; roles: string[]; color: string; bgColor: string }[] = [
  { key: 'digital_marketing', name: 'Marketing', roles: ['Head of Digital Media', 'Digital Marketing', 'Social Media Manager'], color: '#8b5cf6', bgColor: 'bg-violet-50' },
  { key: 'support', name: 'Customer Support', roles: ['Customer Support', 'Head of Customer Support', 'Head of Support'], color: '#0ea5e9', bgColor: 'bg-sky-50' },
  { key: 'bdm', name: 'BDM', roles: ['BDM', 'BDM_Support', 'BDM_Academy', 'BDM_Qwikkie'], color: '#10b981', bgColor: 'bg-emerald-50' },
  { key: 'management', name: 'Management', roles: ['Management', 'Project Manager', 'Executive'], color: '#f59e0b', bgColor: 'bg-amber-50' },
  { key: 'system', name: 'System Administration', roles: ['System Admin'], color: '#ef4444', bgColor: 'bg-red-50' },
];

type TabKey = 'overview' | 'departments' | 'kpi' | 'activity';

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ManagementDashboard() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState('30d');
  const [selDay, setSelDay] = useState('');
  const [selMonth, setSelMonth] = useState('');
  const [selYear, setSelYear] = useState('');
  const [filterDept, setFilterDept] = useState('all');
  const [currentUser] = useState(crmStore.currentUser);

  // Brand state
  const [brands, setBrands] = useState<string[]>(['1Tech Academy', 'Qwikkie']);
  const [selectedBrand, setSelectedBrand] = useState<string>('All Brands');
  const [brandDropdownOpen, setBrandDropdownOpen] = useState(false);
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const brandDropdownRef = useRef<HTMLDivElement>(null);

  // Raw data
  const [tickets, setTickets] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [socialPosts, setSocialPosts] = useState<any[]>([]);
  const [surveys, setSurveys] = useState<any[]>([]);
  const [userProfiles, setUserProfiles] = useState<any[]>([]);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);

  const supabase = createClient();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [t, c, co, v, p, sp, su, up] = await Promise.all([
        supabase.from('tickets').select('*').order('created_at', { ascending: false }),
        supabase.from('campaigns').select('*').order('created_at', { ascending: false }),
        supabase.from('contacts').select('*').order('created_at', { ascending: false }),
        supabase.from('vendors').select('*').order('created_at', { ascending: false }),
        supabase.from('projects').select('*').order('created_at', { ascending: false }),
        supabase.from('social_posts').select('*').order('created_at', { ascending: false }),
        supabase.from('surveys').select('*').order('created_at', { ascending: false }),
        supabase.from('user_profiles').select('*').order('full_name'),
      ]);
      setTickets(t.data || []);
      setCampaigns(c.data || []);
      setContacts(co.data || []);
      setVendors(v.data || []);
      setProjects(p.data || []);
      setSocialPosts(sp.data || []);
      setSurveys(su.data || []);
      setUserProfiles(up.data || []);
    } catch (e) {
      console.error('Management dashboard fetch error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ─── Real-time subscriptions ───────────────────────────────────────────────
  useEffect(() => {
    const sub = (name: string, table: string, setter: (rows: any[]) => void, order = 'created_at', asc = false) =>
      supabase.channel(name).on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        supabase.from(table).select('*').order(order, { ascending: asc }).then(({ data }) => { if (data) setter(data); });
      }).subscribe();
    const channels = [
      sub('rt-tickets', 'tickets', setTickets),
      sub('rt-campaigns', 'campaigns', setCampaigns),
      sub('rt-contacts', 'contacts', setContacts),
      sub('rt-vendors', 'vendors', setVendors),
      sub('rt-projects', 'projects', setProjects),
      sub('rt-social', 'social_posts', setSocialPosts),
      sub('rt-surveys', 'surveys', setSurveys),
      sub('rt-profiles', 'user_profiles', setUserProfiles, 'full_name', true),
    ];
    return () => { channels.forEach(ch => supabase.removeChannel(ch)); };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (brandDropdownRef.current && !brandDropdownRef.current.contains(e.target as Node)) {
        setBrandDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ─── Brand + date filter ───────────────────────────────────────────────────
  // Specific date selection (dd/mm/yyyy): any of day / month / year may be chosen.
  const hasDateSelection = !!(selDay || selMonth || selYear);
  const rangeDays = dateRange === '7d' ? 7 : dateRange === '90d' ? 90 : dateRange === '1y' ? 365 : 30;
  const rangeStart = Date.now() - rangeDays * 24 * 60 * 60 * 1000;
  const inRange = (row: any) => {
    const ts = row?.created_at ? new Date(row.created_at).getTime() : NaN;
    if (isNaN(ts)) return true;
    if (hasDateSelection) {
      const d = new Date(ts);
      if (selDay && d.getDate() !== Number(selDay)) return false;
      if (selMonth && d.getMonth() + 1 !== Number(selMonth)) return false;
      if (selYear && d.getFullYear() !== Number(selYear)) return false;
      return true;
    }
    return ts >= rangeStart;
  };
  const selectedDateLabel = hasDateSelection
    ? `${selDay ? selDay.padStart(2, '0') : 'dd'}/${selMonth ? selMonth.padStart(2, '0') : 'mm'}/${selYear || 'yyyy'}`
    : '';
  const byBrand = (rows: any[], allowMissing = false) =>
    (selectedBrand === 'All Brands' ? rows : rows.filter(r => r.brand === selectedBrand || (allowMissing && !r.brand))).filter(inRange);

  const filteredTickets = byBrand(tickets);
  const filteredCampaigns = byBrand(campaigns);
  const filteredContacts = byBrand(contacts);
  const filteredVendors = byBrand(vendors);
  const filteredProjects = byBrand(projects);
  const filteredSocialPosts = byBrand(socialPosts);
  const filteredSurveys = byBrand(surveys, true);

  const showDept = (key: string) => filterDept === 'all' || filterDept === key;
  const showManagement = filterDept === 'all' || filterDept === 'management';
  const scopedTickets = showDept('support') ? filteredTickets : [];
  const scopedCampaigns = showDept('digital_marketing') ? filteredCampaigns : [];
  const scopedSocialPosts = showDept('digital_marketing') ? filteredSocialPosts : [];
  const scopedSurveys = showDept('digital_marketing') ? filteredSurveys : [];
  const scopedContacts = showDept('bdm') ? filteredContacts : [];
  const scopedVendors = showDept('bdm') ? filteredVendors : [];
  const scopedProjects = showManagement ? filteredProjects : [];

  const { total: totalActivities } = countSystemActivities({
    tickets: scopedTickets,
    campaigns: scopedCampaigns,
    socialPosts: scopedSocialPosts,
    contacts: scopedContacts,
    vendors: scopedVendors,
    projects: scopedProjects,
    surveys: scopedSurveys,
  });

  const isResolved = (t: any) => t.status === 'Resolved' || t.status === 'Closed';
  const totalCustomers = scopedContacts.filter(c => c.contact_type === 'Customer').length;
  const activeVendors = scopedVendors.filter(v => v.stage === 'Active').length;
  const resolvedTickets = scopedTickets.filter(isResolved).length;
  const nowMs = Date.now();
  const isOverdue = (t: any) => {
    if (isResolved(t)) return false;
    if (t.sla_deadline) return new Date(t.sla_deadline).getTime() < nowMs;
    return t.sla_minutes_left < 0;
  };
  const overdueTickets = scopedTickets.filter(isOverdue).length;

  // Department stats (already brand + date filtered)
  const allDeptStats: DeptStats[] = DEPARTMENTS.map(dept => {
    let totalActs = 0, completed = 0, pending = 0, overdue = 0, kpiScore = 0;
    const kpiTarget = 100;

    if (dept.key === 'digital_marketing') {
      totalActs = filteredCampaigns.length + filteredSocialPosts.length + filteredSurveys.length;
      completed = filteredCampaigns.filter(c => c.status === 'Completed').length + filteredSocialPosts.filter(s => s.status === 'Published').length + filteredSurveys.filter(s => s.status === 'Completed' || s.status === 'Closed').length;
      pending = filteredCampaigns.filter(c => c.status === 'Active' || c.status === 'Draft').length;
      overdue = filteredCampaigns.filter(c => c.status === 'Paused').length;
      const avgOpen = filteredCampaigns.length > 0 ? filteredCampaigns.reduce((s, c) => s + (c.open_rate || 0), 0) / filteredCampaigns.length : 0;
      kpiScore = Math.min(100, Math.round(avgOpen * 2.5));
    } else if (dept.key === 'support') {
      totalActs = filteredTickets.length;
      completed = filteredTickets.filter(isResolved).length;
      pending = filteredTickets.filter(t => t.status === 'Open' || t.status === 'In Progress').length;
      overdue = filteredTickets.filter(isOverdue).length;
      kpiScore = filteredTickets.length > 0 ? Math.round((completed / filteredTickets.length) * 100) : 0;
    } else if (dept.key === 'bdm') {
      totalActs = filteredContacts.length + filteredVendors.length;
      completed = filteredVendors.filter(v => v.stage === 'Active').length + filteredContacts.filter(c => c.contact_type === 'Customer').length;
      pending = filteredContacts.filter(c => c.contact_type === 'Lead').length;
      overdue = filteredVendors.filter(v => v.stage === 'Inactive').length;
      kpiScore = totalActs > 0 ? Math.min(100, Math.round((completed / totalActs) * 100)) : 0;
    } else if (dept.key === 'management') {
      totalActs = filteredProjects.length;
      completed = filteredProjects.filter(p => p.status === 'Completed').length;
      pending = filteredProjects.filter(p => p.status !== 'Completed' && p.status !== 'Cancelled' && p.status !== 'On Hold').length;
      overdue = filteredProjects.filter(p => p.status === 'On Hold').length;
      kpiScore = totalActs > 0 ? Math.round((completed / totalActs) * 100) : 0;
    } else {
      // System Admin: account-health KPI only; user accounts are not counted as CRM activities.
      kpiScore = userProfiles.length > 0 ? Math.round((userProfiles.filter(u => u.is_active).length / userProfiles.length) * 100) : 0;
    }

    return {
      name: dept.name, key: dept.key, color: dept.color, bgColor: dept.bgColor,
      totalActivities: totalActs, completed, pending, overdue, kpiScore, kpiTarget,
      trend: kpiScore >= 70 ? 'up' : kpiScore >= 50 ? 'stable' : 'down',
    };
  });
  const deptStats: DeptStats[] = filterDept === 'all' ? allDeptStats : allDeptStats.filter(d => d.key === filterDept);

  const teamSizes: Record<string, number> = {};
  DEPARTMENTS.forEach(d => { teamSizes[d.key] = userProfiles.filter(u => d.roles.includes(u.role)).length; });

  const monthlyTrend = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const month = d.toLocaleString('en-US', { month: 'short' });
    const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return {
      month,
      tickets: scopedTickets.filter(t => t.created_at?.startsWith(monthStr)).length,
      campaigns: scopedCampaigns.filter(c => c.created_at?.startsWith(monthStr)).length,
      contacts: scopedContacts.filter(c => c.created_at?.startsWith(monthStr)).length,
      vendors: scopedVendors.filter(v => v.created_at?.startsWith(monthStr)).length,
    };
  });

  const accountItems: ActivityLogItem[] = showDept('system')
    ? userProfiles.filter(u => u.created_at && inRange(u) && u.role === 'System Admin').map(u => ({
        id: `u-${u.id}`, actor: u.full_name || 'System Admin', role: 'System Admin', department: 'System Administration',
        action: `Account created: ${u.full_name || u.email}`, type: 'Account', status: u.is_active === false ? 'Inactive' : 'Active', created_at: u.created_at,
      }))
    : [];

  const activityLog: ActivityLogItem[] = [
    ...scopedTickets.map(t => ({
      id: `t-${t.id}`, actor: t.contact_name || 'Unknown', role: 'Customer Support', department: 'Customer Support',
      action: `Ticket ${t.ticket_number}: ${t.subject}`, type: 'Ticket', status: t.status, created_at: t.created_at,
    })),
    ...scopedCampaigns.map(c => ({
      id: `c-${c.id}`, actor: 'Marketing Team', role: 'Digital Marketing', department: 'Marketing',
      action: `Campaign: ${c.name}`, type: 'Campaign', status: c.status, created_at: c.created_at,
    })),
    ...scopedSocialPosts.map(s => ({
      id: `sp-${s.id}`, actor: 'Marketing Team', role: 'Social Media Manager', department: 'Marketing',
      action: `Social post: ${s.title || s.platform || 'Untitled'}`, type: 'Social Post', status: s.status, created_at: s.created_at,
    })),
    ...scopedSurveys.map(s => ({
      id: `sv-${s.id}`, actor: 'Marketing Team', role: 'Digital Marketing', department: 'Marketing',
      action: `Survey: ${s.title || s.name || 'Untitled'}`, type: 'Survey', status: s.status, created_at: s.created_at,
    })),
    ...scopedContacts.map(c => ({
      id: `co-${c.id}`, actor: c.full_name, role: 'BDM', department: 'BDM',
      action: `Contact added: ${c.full_name}`, type: 'Contact', status: c.status, created_at: c.created_at,
    })),
    ...scopedVendors.map(v => ({
      id: `v-${v.id}`, actor: v.contact_name || 'BDM Team', role: 'BDM', department: 'BDM',
      action: `Vendor: ${v.name || v.company_name || 'Unnamed vendor'}`, type: 'Vendor', status: v.stage || v.status || 'Active', created_at: v.created_at,
    })),
    ...scopedProjects.map(p => ({
      id: `p-${p.id}`, actor: p.manager || p.owner || 'Management', role: 'Management', department: 'Management',
      action: `Project: ${p.name || p.title || 'Untitled project'}`, type: 'Project', status: p.status, created_at: p.created_at,
    })),
    ...accountItems,
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const tabs: { key: TabKey; label: string; icon: string }[] = [
    { key: 'overview', label: 'Executive Overview', icon: 'HomeIcon' },
    { key: 'departments', label: 'Department', icon: 'BuildingOfficeIcon' },
    { key: 'kpi', label: 'KPI & Business Analytics', icon: 'ChartBarIcon' },
    { key: 'activity', label: 'Activity Monitor', icon: 'ClockIcon' },
  ];

  // Module reset: return every filter/selection to its default state.
  function resetModuleState() {
    setSelectedDept(null);
    setFilterDept('all');
    setSelectedBrand('All Brands');
    setDateRange('30d');
    setSelDay('');
    setSelMonth('');
    setSelYear('');
    setBrandDropdownOpen(false);
  }

  function changeTab(key: TabKey) {
    if (key === activeTab) return;
    resetModuleState();
    setActiveTab(key);
  }

  // Reset when the module is closed (unmounted) so the next visit starts clean.
  useEffect(() => () => { resetModuleState(); }, []);

  function handleAddBrand() {
    const trimmed = newBrandName.trim();
    if (trimmed && !brands.includes(trimmed)) setBrands(prev => [...prev, trimmed]);
    setNewBrandName('');
    setShowAddBrand(false);
    setBrandDropdownOpen(false);
  }

  function selectBrand(brand: string) {
    setSelectedBrand(brand);
    setSelectedDept(null);
    setBrandDropdownOpen(false);
  }

  if (loading) {
    return (
      <AppLayout currentPath="/management-dashboard">
        <div className="flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
            <p className="text-sm text-muted-foreground">Loading executive dashboard...</p>
          </div>
        </div>
      </AppLayout>
    );
  }

  const selectCls = 'px-3 py-1.5 rounded-lg border border-border text-sm bg-white text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <AppLayout currentPath="/management-dashboard">
      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center">
                <Icon name="BuildingOffice2Icon" size={16} className="text-white" />
              </div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Management Centre</h1>
            </div>
            <p className="text-sm text-muted-foreground">Executive Performance & Business Analytics · Welcome, {currentUser.name}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Brand Dropdown */}
            <div className="relative" ref={brandDropdownRef}>
              <button
                onClick={() => setBrandDropdownOpen(!brandDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border text-sm bg-white text-foreground hover:bg-muted/50 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 min-w-[150px] justify-between"
              >
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-indigo-500" />
                  <span className="font-medium">{selectedBrand}</span>
                </div>
                <Icon name="ChevronDownIcon" size={14} className={`text-muted-foreground transition-transform ${brandDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {brandDropdownOpen && (
                <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="py-1">
                    <button
                      onClick={() => selectBrand('All Brands')}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted transition-colors text-left ${selectedBrand === 'All Brands' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-foreground'}`}
                    >
                      <Icon name="Squares2X2Icon" size={14} className="text-muted-foreground flex-shrink-0" />
                      All Brands
                      {selectedBrand === 'All Brands' && <Icon name="CheckIcon" size={13} className="ml-auto text-indigo-600" />}
                    </button>
                    {brands.map(brand => (
                      <button
                        key={brand}
                        onClick={() => selectBrand(brand)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted transition-colors text-left ${selectedBrand === brand ? 'bg-indigo-50 text-indigo-700 font-medium' : 'text-foreground'}`}
                      >
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${brand === '1Tech Academy' ? 'bg-violet-500' : brand === 'Qwikkie' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        {brand}
                        {selectedBrand === brand && <Icon name="CheckIcon" size={13} className="ml-auto text-indigo-600" />}
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-border py-1">
                    <button
                      onClick={() => { setShowAddBrand(true); setBrandDropdownOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-primary hover:bg-primary/5 transition-colors text-left font-medium"
                    >
                      <Icon name="PlusCircleIcon" size={14} className="flex-shrink-0" />
                      Add New Brand
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Date selector — dd/mm/yyyy */}
            <div className="flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-white" title="Select a specific date (dd/mm/yyyy)">
              <Icon name="CalendarDaysIcon" size={14} className="text-muted-foreground" />
              <select value={selDay} onChange={e => setSelDay(e.target.value)} aria-label="Day" className="text-sm bg-transparent focus:outline-none">
                <option value="">dd</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={String(d)}>{String(d).padStart(2, '0')}</option>)}
              </select>
              <span className="text-muted-foreground">/</span>
              <select value={selMonth} onChange={e => setSelMonth(e.target.value)} aria-label="Month" className="text-sm bg-transparent focus:outline-none">
                <option value="">mm</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={String(m)}>{String(m).padStart(2, '0')}</option>)}
              </select>
              <span className="text-muted-foreground">/</span>
              <select value={selYear} onChange={e => setSelYear(e.target.value)} aria-label="Year" className="text-sm bg-transparent focus:outline-none">
                <option value="">yyyy</option>
                {Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map(y => <option key={y} value={String(y)}>{y}</option>)}
              </select>
              {hasDateSelection && (
                <button onClick={() => { setSelDay(''); setSelMonth(''); setSelYear(''); }} className="ml-1 p-0.5 rounded hover:bg-muted" aria-label="Clear date">
                  <Icon name="XMarkIcon" size={12} className="text-muted-foreground" />
                </button>
              )}
            </div>
            {!hasDateSelection && (
              <select value={dateRange} onChange={e => setDateRange(e.target.value)} className={selectCls}>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="1y">Last year</option>
              </select>
            )}
            <select
              value={filterDept}
              onChange={e => { setFilterDept(e.target.value); setSelectedDept(null); }}
              className={selectCls}
            >
              <option value="all">All Departments</option>
              {DEPARTMENTS.map(d => <option key={d.key} value={d.key}>{d.name}</option>)}
            </select>
            <button onClick={fetchAll} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary/90 transition-colors">
              <Icon name="ArrowPathIcon" size={14} />
              Refresh
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-muted/50 p-1 rounded-xl overflow-x-auto">
          {tabs.map(tab => (
            <button
              key={tab.key}
              onClick={() => changeTab(tab.key)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.key ? 'bg-white text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name={tab.icon as any} size={15} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <OverviewTab
            brand={selectedBrand}
            totalActivities={totalActivities}
            overdueTickets={overdueTickets}
            totalTickets={scopedTickets.length}
            resolvedTickets={resolvedTickets}
            totalCustomers={totalCustomers}
            activeVendors={activeVendors}
            deptStats={deptStats}
            monthlyTrend={monthlyTrend}
            dateLabel={selectedDateLabel}
          />
        )}
        {activeTab === 'departments' && (
          <DepartmentTab
            deptStats={deptStats}
            selectedDept={selectedDept}
            setSelectedDept={setSelectedDept}
            teamSizes={teamSizes}
            brand={selectedBrand}
          />
        )}
        {activeTab === 'kpi' && (
          <KPIDashboard
            tickets={tickets}
            campaigns={campaigns}
            contacts={contacts}
            vendors={vendors}
            socialPosts={socialPosts}
            surveys={surveys}
            projects={projects}
            userProfiles={userProfiles}
            selectedBrand={selectedBrand}
          />
        )}
        {activeTab === 'activity' && (
          <ActivityTab activityLog={activityLog} />
        )}
      </div>

      {/* Add New Brand Modal */}
      {showAddBrand && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-foreground">Add New Brand</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Enter the name of the new brand</p>
              </div>
              <button onClick={() => { setShowAddBrand(false); setNewBrandName(''); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand Name *</label>
                <input
                  type="text"
                  value={newBrandName}
                  onChange={e => setNewBrandName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAddBrand(); }}
                  placeholder="e.g. New Brand Name"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  autoFocus
                />
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => { setShowAddBrand(false); setNewBrandName(''); }} className="flex-1 px-4 py-2 text-sm border border-border rounded-lg hover:bg-muted transition-colors">Cancel</button>
                <button
                  type="button"
                  onClick={handleAddBrand}
                  disabled={!newBrandName.trim()}
                  className="flex-1 px-4 py-2 text-sm bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                >
                  Add Brand
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
