'use client';
import React, { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { exportToCSV } from '@/lib/supabase/crmService';

import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  LineChart, Line,
} from 'recharts';

// Campaigns sourced from the Campaigns module (shared list)
interface PerfCampaign {
  id: string; name: string; type: string; status: string;
  sent: number; opened: number; unopened: number; clicked: number; bounced: number; unsubscribed: number;
  openRate: number; clickRate: number; date: string; brand: string;
}
const campaigns: PerfCampaign[] = [];

const trendData: Array<{ month: string; openRate: number; clickRate: number }> = [];

const statusColors: Record<string, string> = {
  Sent: 'bg-green-100 text-green-700',
  Draft: 'bg-gray-100 text-gray-600',
  Scheduled: 'bg-blue-100 text-blue-700',
  Paused: 'bg-amber-100 text-amber-700',
};

const typeColors: Record<string, string> = {
  Newsletter: 'bg-blue-100 text-blue-700',
  Onboarding: 'bg-purple-100 text-purple-700',
  Promotional: 'bg-pink-100 text-pink-700',
  Transactional: 'bg-teal-100 text-teal-700',
};

interface Toast { id: number; msg: string }

export default function CampaignPerformancePage() {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [sortBy, setSortBy] = useState<'openRate' | 'clickRate' | 'sent'>('openRate');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');

  function addToast(msg: string) {
    const id = Date.now();
    setToasts(t => [...t, { id, msg }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const filtered = campaigns
    .filter(c => {
      const matchSearch = c.name.toLowerCase().includes(search.toLowerCase());
      const matchType = filterType === 'All' || c.type === filterType;
      const matchStatus = filterStatus === 'All' || c.status === filterStatus;
      const matchBrand = c.brand === brandView;
      return matchSearch && matchType && matchStatus && matchBrand;
    })
    .sort((a, b) => b[sortBy] - a[sortBy]);

  const sentCampaigns = campaigns.filter(c => c.status === 'Sent' && c.brand === brandView);
  const avgOpenRate = sentCampaigns.length ? (sentCampaigns.reduce((s, c) => s + c.openRate, 0) / sentCampaigns.length).toFixed(1) : '0';
  const avgClickRate = sentCampaigns.length ? (sentCampaigns.reduce((s, c) => s + c.clickRate, 0) / sentCampaigns.length).toFixed(1) : '0';
  const totalSent = sentCampaigns.reduce((s, c) => s + c.sent, 0);

  const barData = filtered.filter(c => c.status === 'Sent').map(c => ({
    name: c.name.length > 14 ? c.name.slice(0, 14) + '…' : c.name,
    openRate: c.openRate,
    clickRate: c.clickRate,
  }));

  function handleExport() {
    const rows = filtered.map(c => ({
      'Campaign ID': c.id,
      'Campaign Name': c.name,
      'Type': c.type,
      'Status': c.status,
      'Brand': c.brand,
      'Date': c.date,
      'Total Sent': c.sent,
      'Opened': c.opened,
      'Unopened': c.unopened,
      'Clicked': c.clicked,
      'Bounced': c.bounced,
      'Unsubscribed': c.unsubscribed,
      'Open Rate (%)': c.openRate,
      'Click Rate (%)': c.clickRate,
    }));
    exportToCSV(rows, 'campaign_performance_report');
    addToast('Campaign performance report exported');
  }

  return (
    <AppLayout currentPath="/campaign-performance">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className="px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600 pointer-events-auto">
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Campaign Performance</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Full campaign analytics — open rates, click rates, and engagement</p>
          </div>
          <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
            <Icon name="ArrowDownTrayIcon" size={15} />
            Export Report
          </button>
        </div>

        {/* Brand Dropdown */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Brand:</span>
          <select
            value={brandView}
            onChange={e => setBrandView(e.target.value as 'Qwikkie' | '1Tech Academy')}
            className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="1Tech Academy">1Tech Academy</option>
            <option value="Qwikkie">Qwikkie</option>
          </select>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Campaigns', value: campaigns.filter(c => c.brand === brandView).length.toString(), icon: 'EnvelopeIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Total Sent', value: sentCampaigns.reduce((s, c) => s + c.sent, 0).toLocaleString(), icon: 'PaperAirplaneIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Avg Open Rate', value: sentCampaigns.length ? `${(sentCampaigns.reduce((s, c) => s + c.openRate, 0) / sentCampaigns.length).toFixed(1)}%` : '– –', icon: 'EnvelopeOpenIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Avg Click Rate', value: sentCampaigns.length ? `${(sentCampaigns.reduce((s, c) => s + c.clickRate, 0) / sentCampaigns.length).toFixed(1)}%` : '– –', icon: 'CursorArrowRaysIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
          ].map(stat => (
            <div key={stat.label} className={`card border ${stat.color} p-4`}>
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                  <p className="text-xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className="xl:col-span-3 card p-5">
            <h2 className="text-base font-semibold text-foreground mb-4">Open Rate vs Click Rate by Campaign</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={filtered.filter(c => c.status === 'Sent').map(c => ({ name: c.name.length > 14 ? c.name.slice(0, 14) + '…' : c.name, openRate: c.openRate, clickRate: c.clickRate }))} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(v: number) => `${v}%`} />
                <Legend />
                <Bar dataKey="openRate" name="Open Rate" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                <Bar dataKey="clickRate" name="Click Rate" fill="#10b981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="xl:col-span-2 card p-5">
            <h2 className="text-base font-semibold text-foreground mb-4">Open Rate Trend (5 months)</h2>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={[
                { month: 'Apr', openRate: 31.2, clickRate: 9.4 },
                { month: 'May', openRate: 34.8, clickRate: 11.2 },
                { month: 'Jun', openRate: 36.1, clickRate: 12.0 },
                { month: 'Jul', openRate: 39.5, clickRate: 13.8 },
                { month: 'Aug', openRate: 42.3, clickRate: 15.1 },
              ]} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(v: number) => `${v}%`} />
                <Legend />
                <Line type="monotone" dataKey="openRate" name="Open Rate" stroke="#3b82f6" strokeWidth={2} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="clickRate" name="Click Rate" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Table */}
        <div className="card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">{filtered.length} campaigns · {brandView}</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterType} onChange={e => setFilterType(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Types</option>
                {['Newsletter', 'Onboarding', 'Promotional', 'Transactional'].map(t => <option key={t}>{t}</option>)}
              </select>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                {['Sent', 'Draft', 'Scheduled', 'Paused'].map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="openRate">Sort: Open Rate</option>
                <option value="clickRate">Sort: Click Rate</option>
                <option value="sent">Sort: Sent</option>
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search campaigns..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Campaign</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Type</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Sent</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Opened</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Unopened</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Clicked</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Open Rate</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Click Rate</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 && (
                  <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-muted-foreground">No campaigns found</td></tr>
                )}
                {filtered.map(c => (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.id}</p>
                    </td>
                    <td className="px-4 py-3"><span className={`badge ${typeColors[c.type]}`}>{c.type}</span></td>
                    <td className="px-4 py-3"><span className={`badge ${statusColors[c.status]}`}>{c.status}</span></td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">{c.sent > 0 ? c.sent.toLocaleString() : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{c.opened > 0 ? c.opened.toLocaleString() : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-600 font-medium">{c.unopened > 0 ? c.unopened.toLocaleString() : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{c.clicked > 0 ? c.clicked.toLocaleString() : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {c.openRate > 0 ? (
                        <span className={`font-semibold tabular-nums ${c.openRate >= 50 ? 'text-green-600' : c.openRate >= 35 ? 'text-foreground' : 'text-amber-600'}`}>
                          {c.openRate}%
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c.clickRate > 0 ? (
                        <span className={`font-semibold tabular-nums ${c.clickRate >= 25 ? 'text-green-600' : c.clickRate >= 12 ? 'text-foreground' : 'text-amber-600'}`}>
                          {c.clickRate}%
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{c.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
