'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, PieChart, Pie, Cell, Legend } from 'recharts';
import { exportToCSV } from '@/lib/supabase/crmService';
import { useAuth } from '@/contexts/AuthContext';
import { crmStore } from '@/lib/crmStore';
import SupportAnalyticsDashboard from './components/SupportAnalyticsDashboard';


type TicketTrendRow = { month: string; tickets: number; resolved: number };
type CampaignPerfRow = { name: string; openRate: number; clickRate: number };
type KPIRow = { label: string; value: string; change: string; positive: boolean; icon: string };
type ChannelRow = { name: string; value: number; color: string };
type DeptRow = { dept: string; metric: string; value: string; target: string; onTrack: boolean };

interface BrandPeriodData {
  ticketTrend: TicketTrendRow[];
  campaignPerf: CampaignPerfRow[];
  kpis: KPIRow[];
  channels: ChannelRow[];
  deptSummary: DeptRow[];
}

const emptyKpis = (periodLabel: string): KPIRow[] => [
  { label: `Total Tickets (${periodLabel})`, value: '0', change: '—', positive: true, icon: 'TicketIcon' },
  { label: 'Resolution Rate', value: '0%', change: '—', positive: true, icon: 'CheckCircleIcon' },
  { label: 'Avg CSAT Score', value: '0 / 5', change: '—', positive: true, icon: 'StarIcon' },
  { label: 'Campaign Open Rate', value: '0%', change: '—', positive: true, icon: 'EnvelopeOpenIcon' },
  { label: 'Lead Conversion', value: '0%', change: '—', positive: true, icon: 'ArrowTrendingUpIcon' },
  { label: 'Active Vendors', value: '0', change: '—', positive: true, icon: 'BuildingOfficeIcon' },
];

const emptyPeriodData = (periodLabel: string): BrandPeriodData => ({
  ticketTrend: [],
  campaignPerf: [],
  kpis: emptyKpis(periodLabel),
  channels: [],
  deptSummary: [],
});

const PERIODS = ['Aug 2026', 'Jul 2026', 'Jun 2026', 'Q3 2026'];

const brandData: Record<'1Tech Academy' | 'Qwikkie', Record<string, BrandPeriodData>> = {
  '1Tech Academy': Object.fromEntries(PERIODS.map(p => [p, emptyPeriodData(p.startsWith('Q') ? 'Q3' : p.split(' ')[0])])),
  'Qwikkie': Object.fromEntries(PERIODS.map(p => [p, emptyPeriodData(p.startsWith('Q') ? 'Q3' : p.split(' ')[0])])),
};

interface Toast { id: number; msg: string }

export default function AnalyticsPage() {
  const { userProfile } = useAuth();
  const [, setStoreTick] = useState(0);
  useEffect(() => {
    const unsub = crmStore.subscribe(() => setStoreTick(n => n + 1));
    return () => { unsub(); };
  }, []);
  const currentUser = crmStore.currentUser;
  const isCRMAdmin = currentUser.role === 'CRM Admin';
  // Head of Customer Support sees only Support/Customer Care data
  const isHeadOfCustomerSupport = currentUser.role === 'Head of Customer Support';
  const rawDepartment = userProfile?.department || null;
  const userDepartment = (() => {
    if (currentUser.role === 'Customer Support' || isHeadOfCustomerSupport) return 'Customer Care';
    if (currentUser.role === 'Digital Marketing' || currentUser.role === 'Head of Digital Media') return 'Digital Marketing';
    if (currentUser.role === 'BDM' || currentUser.role === 'BDM_Academy' || currentUser.role === 'BDM_Qwikkie') return 'Business Development';
    return rawDepartment;
  })();
  const isDeptFiltered = !isCRMAdmin && !!userDepartment;

  const [period, setPeriod] = useState('Aug 2026');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');

  function addToast(msg: string) {
    const id = Date.now();
    setToasts(t => [...t, { id, msg }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const currentBrandData = brandData[brandView];
  const currentData = currentBrandData[period] || currentBrandData['Aug 2026'];
  const { kpis, ticketTrend, campaignPerf, channels, deptSummary } = currentData;

  // Filter dept summary for non-admins: show only their department row
  const visibleDeptSummary = isDeptFiltered
    ? deptSummary.filter(row => row.dept.toLowerCase().includes((userDepartment || '').toLowerCase()))
    : deptSummary;

  function handleExport() {
    const kpiRows = kpis.map(k => ({ Metric: k.label, Value: k.value, Change: k.change }));
    const trendRows = ticketTrend.map(r => ({ Period: r.month, 'Total Tickets': r.tickets, Resolved: r.resolved }));
    const campaignRows = campaignPerf.map(r => ({ Campaign: r.name, 'Open Rate (%)': r.openRate, 'Click Rate (%)': r.clickRate }));
    exportToCSV([...kpiRows], `analytics_kpis_${brandView.replace(' ', '_')}_${period.replace(' ', '_')}`);
    if (trendRows.length > 0) {
      exportToCSV([...trendRows], `analytics_ticket_trend_${brandView.replace(' ', '_')}_${period.replace(' ', '_')}`);
    }
    if (campaignRows.length > 0) {
      exportToCSV([...campaignRows], `analytics_campaign_perf_${brandView.replace(' ', '_')}_${period.replace(' ', '_')}`);
    }
    addToast(`${brandView} analytics for ${period} exported`);
  }

  if (isHeadOfCustomerSupport || userProfile?.role === 'Head of Customer Support') {
    return (
      <AppLayout currentPath="/analytics">
        <SupportAnalyticsDashboard />
      </AppLayout>
    );
  }

  return (
    <AppLayout currentPath="/analytics">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand Toggle */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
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
          {isDeptFiltered && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200">
              Dept: {userDepartment}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Analytics</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {brandView} · {isDeptFiltered ? `${userDepartment} department insights` : 'Business performance & strategic insights · Management'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select value={period} onChange={e => setPeriod(e.target.value)}
              className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
              {PERIODS.map(p => <option key={p}>{p}</option>)}
            </select>
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={14} />
              Export
            </button>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {kpis.map(kpi => (
            <div key={kpi.label} className="card border border-border p-4">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center mb-2">
                <Icon name={kpi.icon as Parameters<typeof Icon>[0]['name']} size={16} className="text-primary" />
              </div>
              <p className="text-xs text-muted-foreground font-medium">{kpi.label}</p>
              <p className="text-lg font-bold text-foreground mt-0.5">{kpi.value}</p>
              <div className="flex items-center gap-1 mt-1">
                <span className="text-xs font-medium text-muted-foreground">{kpi.change}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card border border-border p-4">
            <h3 className="font-semibold text-foreground mb-4">Ticket Volume vs Resolution — {brandView}</h3>
            {ticketTrend.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-16">No ticket data yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={ticketTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="tickets" stroke="#6366f1" fill="#6366f120" name="Total Tickets" />
                  <Area type="monotone" dataKey="resolved" stroke="#22c55e" fill="#22c55e20" name="Resolved" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="card border border-border p-4">
            <h3 className="font-semibold text-foreground mb-4">Campaign Performance — {brandView}</h3>
            {campaignPerf.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-16">No campaign data yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={campaignPerf}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="openRate" fill="#6366f1" name="Open Rate %" radius={[3,3,0,0]} />
                  <Bar dataKey="clickRate" fill="#3b82f6" name="Click Rate %" radius={[3,3,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="card border border-border p-4 lg:col-span-1">
            <h3 className="font-semibold text-foreground mb-4">Ticket Channels — {brandView}</h3>
            {channels.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-14">No channel data yet</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={channels} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value">
                    {channels.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => [`${value}%`, 'Share']} />
                  <Legend iconSize={10} wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="card border border-border p-4 lg:col-span-2">
            <h3 className="font-semibold text-foreground mb-4">
              Department Performance Summary — {brandView}
              {isDeptFiltered && <span className="ml-2 text-xs font-normal text-blue-600">({userDepartment} only)</span>}
            </h3>
            <div className="space-y-3">
              {visibleDeptSummary.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No department data yet.</p>
              ) : visibleDeptSummary.map(row => (
                <div key={row.dept} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <div>
                    <p className="text-sm font-medium text-foreground">{row.dept}</p>
                    <p className="text-xs text-muted-foreground">{row.metric}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-foreground">{row.value}</p>
                    <div className="flex items-center justify-end gap-1">
                      <span className={`text-xs ${row.onTrack ? 'text-green-600' : 'text-red-500'}`}>
                        {row.onTrack ? '✓ On Track' : '✗ Below Target'}
                      </span>
                      <span className="text-xs text-muted-foreground">· Target: {row.target}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
