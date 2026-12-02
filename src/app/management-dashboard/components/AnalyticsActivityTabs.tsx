'use client';
import React, { useState, useEffect } from 'react';
import Pagination, { MAX_PAGE_SIZE } from '@/components/Pagination';

export interface ActivityLogItem {
  id: string;
  actor: string;
  role: string;
  department: string;
  action: string;
  type: string;
  status: string;
  created_at: string;
}

export const ACTIVITY_DEPARTMENTS = ['Marketing', 'Customer Support', 'BDM', 'Management', 'System Administration'];

export function ActivityTab({ activityLog }: { activityLog: ActivityLogItem[] }) {
  const [filterDept, setFilterDept] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filtered = activityLog.filter(a => {
    if (filterDept !== 'all' && a.department !== filterDept) return false;
    if (filterType !== 'all' && a.type !== filterType) return false;
    if (filterStatus !== 'all' && a.status !== filterStatus) return false;
    if (search && !a.action.toLowerCase().includes(search.toLowerCase()) && !a.actor.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  useEffect(() => { setPage(1); }, [filterDept, filterType, filterStatus, search, activityLog.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / MAX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * MAX_PAGE_SIZE, safePage * MAX_PAGE_SIZE);

  const deptCounts: Record<string, number> = {};
  ACTIVITY_DEPARTMENTS.forEach(d => { deptCounts[d] = activityLog.filter(a => a.department === d).length; });

  const typeColors: Record<string, string> = {
    Ticket: 'bg-sky-100 text-sky-700',
    Campaign: 'bg-violet-100 text-violet-700',
    'Social Post': 'bg-fuchsia-100 text-fuchsia-700',
    Survey: 'bg-pink-100 text-pink-700',
    Contact: 'bg-emerald-100 text-emerald-700',
    Vendor: 'bg-teal-100 text-teal-700',
    Project: 'bg-amber-100 text-amber-700',
    Account: 'bg-red-100 text-red-700',
  };

  const selectCls = 'px-3 py-1.5 rounded-lg border border-border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {ACTIVITY_DEPARTMENTS.map(d => (
          <button
            key={d}
            onClick={() => setFilterDept(filterDept === d ? 'all' : d)}
            className={`text-left bg-card border rounded-xl p-3 transition-all hover:shadow-sm ${filterDept === d ? 'border-primary bg-primary/5' : 'border-border'}`}
          >
            <p className="text-xs text-muted-foreground truncate">{d}</p>
            <p className="text-xl font-bold text-foreground">{deptCounts[d] ?? 0}</p>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          placeholder="Search activities..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className={`${selectCls} w-48`}
        />
        <select value={filterDept} onChange={e => setFilterDept(e.target.value)} className={selectCls}>
          <option value="all">All Departments</option>
          {ACTIVITY_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={filterType} onChange={e => setFilterType(e.target.value)} className={selectCls}>
          <option value="all">All Types</option>
          {Object.keys(typeColors).map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className={selectCls}>
          <option value="all">All Statuses</option>
          <option value="Open">Open</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
          <option value="Closed">Closed</option>
          <option value="Active">Active</option>
          <option value="Completed">Completed</option>
          <option value="Published">Published</option>
        </select>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Activity Log</h3>
          <span className="text-xs text-muted-foreground">{filtered.length} activities</span>
        </div>
        <div className="divide-y divide-border">
          {pageRows.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">No activities to show.</div>
          ) : pageRows.map(a => (
            <div key={a.id} className="px-5 py-3.5 hover:bg-muted/20 transition-colors">
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0 ${typeColors[a.type] || 'bg-gray-100 text-gray-700'}`}>{a.type}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground truncate">{a.action}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-muted-foreground">{a.department}</span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="text-xs text-muted-foreground">{a.actor}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="text-xs text-muted-foreground">{new Date(a.created_at).toISOString().slice(8, 10)}/{new Date(a.created_at).toISOString().slice(5, 7)}/{new Date(a.created_at).toISOString().slice(0, 4)}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    a.status === 'Resolved' || a.status === 'Closed' || a.status === 'Completed' || a.status === 'Published'
                      ? 'bg-emerald-100 text-emerald-700'
                      : a.status === 'Open' || a.status === 'Active' || a.status === 'In Progress' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                  }`}>{a.status}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        <Pagination page={safePage} total={filtered.length} onPageChange={setPage} />
      </div>
    </div>
  );
}
