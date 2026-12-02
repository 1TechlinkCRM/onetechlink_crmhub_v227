'use client';
import React from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, Legend, AreaChart, Area,
} from 'recharts';
import type { DeptStats } from './DepartmentTab';

interface OverviewTabProps {
  brand: string;
  totalActivities: number;
  overdueTickets: number;
  totalTickets: number;
  resolvedTickets: number;
  totalCustomers: number;
  activeVendors: number;
  deptStats: DeptStats[];
  monthlyTrend: Array<{ month: string; tickets: number; campaigns: number; contacts: number; vendors: number }>;
  dateLabel: string;
}

type Card = { label: string; value: string | number; icon: string; color: string; bg: string; border: string };

export default function OverviewTab({
  brand, totalActivities, overdueTickets, totalTickets, resolvedTickets, totalCustomers, activeVendors, deptStats, monthlyTrend, dateLabel,
}: OverviewTabProps) {
  const overallKPI = deptStats.length > 0 ? Math.round(deptStats.reduce((s, d) => s + d.kpiScore, 0) / deptStats.length) : 0;
  const isAll = brand === 'All Brands';
  const isQwikkie = brand === 'Qwikkie';
  const isAcademy = brand === '1Tech Academy';

  const kpiCard: Card = { label: isAll ? 'Overall KPI' : 'Department KPI Achievement', value: `${overallKPI}%`, icon: 'TrophyIcon', color: 'text-indigo-600', bg: 'bg-indigo-50', border: 'border-indigo-200' };
  const actCard: Card = { label: isAll ? 'Total Activities (All Departments)' : 'Department Activities', value: totalActivities, icon: 'BoltIcon', color: 'text-violet-600', bg: 'bg-violet-50', border: 'border-violet-200' };

  let cards: Card[];
  if (isAll) {
    cards = [kpiCard, actCard];
  } else if (isQwikkie) {
    cards = [
      { label: 'Customers Registered', value: totalCustomers, icon: 'UsersIcon', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
      { label: 'Active Vendors', value: activeVendors, icon: 'BuildingOfficeIcon', color: 'text-amber-600', bg: 'bg-amber-50', border: 'border-amber-200' },
      { label: 'Resolved Tickets', value: resolvedTickets, icon: 'CheckCircleIcon', color: 'text-sky-600', bg: 'bg-sky-50', border: 'border-sky-200' },
      kpiCard,
      actCard,
    ];
  } else {
    cards = [
      { label: 'Total Tickets', value: totalTickets, icon: 'TicketIcon', color: 'text-sky-600', bg: 'bg-sky-50', border: 'border-sky-200' },
      { label: 'Overdue Tickets', value: overdueTickets, icon: 'ExclamationTriangleIcon', color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
      { label: 'Resolved / Closed Tickets', value: resolvedTickets, icon: 'CheckCircleIcon', color: 'text-emerald-600', bg: 'bg-emerald-50', border: 'border-emerald-200' },
      kpiCard,
      actCard,
    ];
  }
  const gridCls = cards.length <= 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-5';

  return (
    <div className="space-y-6">
      {dateLabel && (
        <p className="text-xs text-muted-foreground">Showing records for <span className="font-semibold text-foreground">{dateLabel}</span></p>
      )}

      <div className={`grid grid-cols-2 ${gridCls} gap-4`}>
        {cards.map(m => (
          <div key={m.label} className={`${m.bg} border ${m.border} rounded-xl p-4`}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-muted-foreground">{m.label}</p>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center">
                <Icon name={m.icon as any} size={16} className={m.color} />
              </div>
            </div>
            <p className={`text-2xl font-bold ${m.color}`}>{m.value}</p>
          </div>
        ))}
      </div>

      {!isAll && (
        <>
          <div className="bg-card border border-border rounded-xl p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Department KPI Achievement — {brand}</h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={deptStats} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.split(' ')[0]} />
                <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                <Tooltip formatter={(v: any) => [`${v}%`, 'KPI Score']} />
                <Bar dataKey="kpiScore" radius={[4, 4, 0, 0]}>
                  {deptStats.map(d => <Cell key={d.key} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-foreground">Activities by Department — {brand}</h3>
              <span className="text-xs text-muted-foreground">Total: <span className="font-semibold text-foreground">{totalActivities}</span></span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {deptStats.map(d => (
                <div key={d.key} className={`${d.bgColor} border border-border rounded-lg p-3`}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: d.color }} />
                    <p className="text-xs text-muted-foreground truncate">{d.name}</p>
                  </div>
                  <p className="text-xl font-bold text-foreground">{d.totalActivities}</p>
                  <p className="text-xs text-muted-foreground">
                    {totalActivities > 0 ? Math.round((d.totalActivities / totalActivities) * 100) : 0}% of total
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Business Growth Trends — {brand} (6 Months)</h3>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={monthlyTrend} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                {isAcademy && <Area type="monotone" dataKey="tickets" name="Support Tickets" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.15} strokeWidth={2} />}
                <Area type="monotone" dataKey="contacts" name="New Contacts" stroke="#10b981" fill="#10b981" fillOpacity={0.15} strokeWidth={2} />
                <Area type="monotone" dataKey="campaigns" name="Campaigns" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.15} strokeWidth={2} />
                {isQwikkie && <Area type="monotone" dataKey="vendors" name="Vendors" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} strokeWidth={2} />}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}
