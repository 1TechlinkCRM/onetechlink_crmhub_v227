'use client';
import React, { useMemo, useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell, LineChart, Line,
} from 'recharts';

interface KPIDashboardProps {
  tickets: any[];
  campaigns: any[];
  contacts: any[];
  vendors: any[];
  socialPosts: any[];
  surveys: any[];
  projects?: any[];
  userProfiles: any[];
  selectedBrand: string;
}

type DeptKey = 'support' | 'digital' | 'bdm' | 'management' | 'system';

const DEPT_DEFS: { key: DeptKey; name: string; color: string; roles: string[] }[] = [
  { key: 'digital', name: 'Marketing', color: '#8b5cf6', roles: ['Digital Marketing', 'Head of Digital Media', 'Social Media Manager'] },
  { key: 'support', name: 'Customer Support', color: '#0ea5e9', roles: ['Customer Support', 'Head of Customer Support', 'Head of Support'] },
  { key: 'bdm', name: 'BDM', color: '#10b981', roles: ['BDM', 'BDM_Support', 'BDM_Academy', 'BDM_Qwikkie'] },
  { key: 'management', name: 'Management', color: '#f59e0b', roles: ['Management', 'Project Manager', 'Executive'] },
  { key: 'system', name: 'System Administration', color: '#ef4444', roles: ['CRM Admin', 'System Admin'] },
];

const QUARTERS = [
  { key: 'Q1', label: 'Q1 (Jan–Mar)', startMonth: 0, endMonth: 2 },
  { key: 'Q2', label: 'Q2 (Apr–Jun)', startMonth: 3, endMonth: 5 },
  { key: 'Q3', label: 'Q3 (Jul–Sep)', startMonth: 6, endMonth: 8 },
  { key: 'Q4', label: 'Q4 (Oct–Dec)', startMonth: 9, endMonth: 11 },
];

const KPI_STATUS = (pct: number) => {
  if (pct >= 110) return { label: 'Exceeding Target', color: 'text-emerald-700', bg: 'bg-emerald-100' };
  if (pct >= 90) return { label: 'On Target', color: 'text-blue-700', bg: 'bg-blue-100' };
  if (pct >= 70) return { label: 'At Risk', color: 'text-amber-700', bg: 'bg-amber-100' };
  return { label: 'Below Target', color: 'text-red-700', bg: 'bg-red-100' };
};

function pad(n: number) { return String(n).padStart(2, '0'); }
function toInputDate(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function fmtDMY(iso: string) {
  if (!iso) return 'dd/mm/yyyy';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function quarterRange(year: number, q: typeof QUARTERS[number]) {
  const start = new Date(year, q.startMonth, 1);
  const end = new Date(year, q.endMonth + 1, 0);
  return { start: toInputDate(start), end: toInputDate(end) };
}
function currentQuarter() {
  return QUARTERS[Math.floor(new Date().getMonth() / 3)];
}

// Merged module: KPI Dashboard + Business Analytics (single source of department figures).
export default function KPIDashboard({ tickets, campaigns, contacts, vendors, socialPosts, surveys, projects = [], userProfiles, selectedBrand }: KPIDashboardProps) {
  const initialYear = new Date().getFullYear();
  const initialQ = currentQuarter();
  const initialRange = quarterRange(initialYear, initialQ);

  const [year, setYear] = useState(initialYear);
  const [quarter, setQuarter] = useState<string>(initialQ.key);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [deptFilter, setDeptFilter] = useState<'all' | DeptKey>('all');

  function applyQuarter(y: number, qKey: string) {
    const q = QUARTERS.find(x => x.key === qKey) || QUARTERS[0];
    const r = quarterRange(y, q);
    setYear(y);
    setQuarter(qKey);
    setStartDate(r.start);
    setEndDate(r.end);
  }

  const invalidRange = !!startDate && !!endDate && startDate > endDate;

  const { rows, trend } = useMemo(() => {
    if (invalidRange || !startDate || !endDate) return { rows: [] as any[], trend: [] as any[] };
    const startMs = new Date(`${startDate}T00:00:00`).getTime();
    const endMs = new Date(`${endDate}T23:59:59.999`).getTime();
    const inPeriod = (r: any) => {
      const ts = r?.created_at ? new Date(r.created_at).getTime() : NaN;
      return !isNaN(ts) && ts >= startMs && ts <= endMs;
    };
    const brandOk = (r: any) => selectedBrand === 'All Brands' || r.brand === selectedBrand;
    const t = tickets.filter(brandOk).filter(inPeriod);
    const c = campaigns.filter(brandOk).filter(inPeriod);
    const sp = socialPosts.filter(brandOk).filter(inPeriod);
    const sv = surveys.filter(r => brandOk(r) || !r.brand).filter(inPeriod);
    const co = contacts.filter(brandOk).filter(inPeriod);
    const v = vendors.filter(brandOk).filter(inPeriod);
    const pj = projects.filter(brandOk).filter(inPeriod);

    const built = DEPT_DEFS.map(def => {
      let total = 0, completed = 0, pending = 0, overdue = 0, score = 0;
      let detail = '';
      if (def.key === 'support') {
        total = t.length;
        completed = t.filter(x => x.status === 'Resolved' || x.status === 'Closed').length;
        pending = t.filter(x => x.status === 'Open' || x.status === 'In Progress' || x.status === 'Escalated').length;
        overdue = t.filter(x => x.status !== 'Resolved' && x.status !== 'Closed' && x.sla_deadline && new Date(x.sla_deadline).getTime() < Date.now()).length;
        score = total > 0 ? Math.round((completed / total) * 100) : 0;
        detail = `${completed} of ${total} tickets resolved`;
      } else if (def.key === 'digital') {
        total = c.length + sp.length + sv.length;
        completed = c.filter(x => x.status === 'Completed').length + sp.filter(x => x.status === 'Published').length + sv.filter(x => x.status === 'Completed' || x.status === 'Closed').length;
        pending = c.filter(x => x.status === 'Active' || x.status === 'Draft').length + sp.filter(x => x.status === 'Scheduled' || x.status === 'Draft').length;
        overdue = c.filter(x => x.status === 'Paused').length + sp.filter(x => x.status === 'Failed').length;
        score = total > 0 ? Math.round((completed / total) * 100) : 0;
        detail = `${c.length} campaigns · ${sp.length} posts · ${sv.length} surveys`;
      } else if (def.key === 'bdm') {
        total = co.length + v.length;
        completed = v.filter(x => x.stage === 'Active').length + co.filter(x => x.contact_type === 'Customer').length;
        pending = co.filter(x => x.contact_type === 'Lead').length + v.filter(x => x.stage !== 'Active' && x.stage !== 'Inactive').length;
        overdue = v.filter(x => x.stage === 'Inactive').length;
        score = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
        detail = `${co.length} contacts · ${v.length} vendors`;
      } else if (def.key === 'management') {
        total = pj.length;
        completed = pj.filter(x => x.status === 'Completed').length;
        pending = pj.filter(x => x.status !== 'Completed' && x.status !== 'Cancelled' && x.status !== 'On Hold').length;
        overdue = pj.filter(x => x.status === 'On Hold').length;
        score = total > 0 ? Math.round((completed / total) * 100) : 0;
        detail = `${completed} of ${total} projects completed`;
      } else {
        const team = userProfiles.filter(u => def.roles.includes(u.role));
        const active = team.filter(u => u.is_active !== false).length;
        total = team.length;
        completed = active;
        pending = 0;
        overdue = team.length - active;
        score = team.length > 0 ? Math.round((active / team.length) * 100) : 0;
        detail = `${active} of ${team.length} accounts active`;
      }
      return { ...def, total, completed, pending, overdue, score, detail };
    });

    // Monthly trend inside the selected period (no duplicate of department table).
    const months: { key: string; label: string }[] = [];
    const cursor = new Date(startMs);
    cursor.setDate(1);
    while (cursor.getTime() <= endMs && months.length < 12) {
      months.push({
        key: `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}`,
        label: cursor.toLocaleString('en-US', { month: 'short', year: '2-digit' }),
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    const trendRows = months.map(m => ({
      month: m.label,
      Support: t.filter(x => x.created_at?.startsWith(m.key)).length,
      Marketing: c.filter(x => x.created_at?.startsWith(m.key)).length + sp.filter(x => x.created_at?.startsWith(m.key)).length,
      BDM: co.filter(x => x.created_at?.startsWith(m.key)).length + v.filter(x => x.created_at?.startsWith(m.key)).length,
      Management: pj.filter(x => x.created_at?.startsWith(m.key)).length,
    }));

    return { rows: built, trend: trendRows };
  }, [tickets, campaigns, contacts, vendors, socialPosts, surveys, projects, userProfiles, selectedBrand, startDate, endDate, invalidRange]);

  const visible = deptFilter === 'all' ? rows : rows.filter(r => r.key === deptFilter);
  const overall = visible.length > 0 ? Math.round(visible.reduce((s, r) => s + r.score, 0) / visible.length) : 0;
  const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
  const contribution = visible.map(r => ({ name: r.name, value: r.total, color: r.color }));
  const hasContribution = contribution.some(d => d.value > 0);
  const hasTrend = trend.some((r: any) => r.Support || r.Marketing || r.BDM || r.Management);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">KPI & Business Analytics</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Select a quarter, or choose a start and end date within the reporting cycle · {selectedBrand}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Year</label>
            <select value={year} onChange={e => applyQuarter(Number(e.target.value), quarter)} className="px-3 py-1.5 rounded-lg border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30">
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Quarter</label>
            <div className="flex gap-1 bg-muted/50 p-1 rounded-lg">
              {QUARTERS.map(q => (
                <button
                  key={q.key}
                  onClick={() => applyQuarter(year, q.key)}
                  title={q.label}
                  className={`px-3 py-1 rounded-md text-sm font-medium transition-all ${quarter === q.key ? 'bg-white text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {q.key}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Start date</label>
            <input type="date" value={startDate} max={endDate || undefined} onChange={e => setStartDate(e.target.value)} className="px-3 py-1.5 rounded-lg border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">End date</label>
            <input type="date" value={endDate} min={startDate || undefined} onChange={e => setEndDate(e.target.value)} className="px-3 py-1.5 rounded-lg border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Department</label>
            <select value={deptFilter} onChange={e => setDeptFilter(e.target.value as 'all' | DeptKey)} className="px-3 py-1.5 rounded-lg border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30">
              <option value="all">All departments</option>
              {DEPT_DEFS.map(d => <option key={d.key} value={d.key}>{d.name}</option>)}
            </select>
          </div>
        </div>
        {invalidRange ? (
          <p className="text-xs text-red-600">The start date must be on or before the end date.</p>
        ) : (
          <p className="text-xs text-muted-foreground">Reporting period: <span className="font-medium text-foreground">{fmtDMY(startDate)} – {fmtDMY(endDate)}</span></p>
        )}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Overall KPI Achievement', value: `${overall}%`, color: 'text-indigo-600' },
          { label: 'Total Activities', value: visible.reduce((s, r) => s + r.total, 0), color: 'text-violet-600' },
          { label: 'Completed', value: visible.reduce((s, r) => s + r.completed, 0), color: 'text-emerald-600' },
          { label: 'Overdue', value: visible.reduce((s, r) => s + r.overdue, 0), color: 'text-red-600' },
        ].map(m => (
          <div key={m.label} className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted-foreground mb-1">{m.label}</p>
            <p className={`text-2xl font-bold ${m.color}`}>{m.value}</p>
          </div>
        ))}
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Department KPI — {fmtDMY(startDate)} to {fmtDMY(endDate)}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-muted/30">
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Department</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Activities</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Completed</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Pending</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Overdue</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Achievement</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map(r => {
                const st = KPI_STATUS(r.score);
                return (
                  <tr key={r.key} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: r.color }} />
                        <div>
                          <p className="text-sm font-medium text-foreground">{r.name}</p>
                          <p className="text-xs text-muted-foreground">{r.detail}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-sm text-right font-medium text-foreground">{r.total}</td>
                    <td className="px-4 py-3.5 text-sm text-right text-emerald-600 font-medium">{r.completed}</td>
                    <td className="px-4 py-3.5 text-sm text-right text-amber-600 font-medium">{r.pending}</td>
                    <td className="px-4 py-3.5 text-sm text-right text-red-600 font-medium">{r.overdue}</td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, r.score)}%`, backgroundColor: r.color }} />
                        </div>
                        <span className="text-sm font-semibold" style={{ color: r.color }}>{r.score}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium ${st.bg} ${st.color}`}>{st.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Completed vs Pending vs Overdue</h3>
          {visible.every(r => r.total === 0) ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2"><Icon name="ChartBarIcon" size={16} />No activity recorded in this period.</span>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={visible} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.split(' ')[0]} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="overdue" name="Overdue" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Department Contribution to Business</h3>
          {!hasContribution ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No activity recorded in this period.</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={contribution} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, percent }: any) => `${String(name).split(' ')[0]} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                  {contribution.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5">
        <h3 className="text-sm font-semibold text-foreground mb-4">Performance Trend — {fmtDMY(startDate)} to {fmtDMY(endDate)}</h3>
        {!hasTrend ? (
          <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No data yet for this period.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={trend} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="Support" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Marketing" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="BDM" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="Management" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
