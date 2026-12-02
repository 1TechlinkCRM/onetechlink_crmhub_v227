'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

interface HeatmapPage {
  page: string;
  visits: number;
  avgTime: string;
  bounceRate: number;
  clicks: number;
  scrollDepth: number;
}

interface ABTest {
  id: string;
  name: string;
  variantA: string;
  variantB: string;
  goal: string;
  url: string;
  status: 'Running' | 'Completed' | 'Paused' | 'Draft';
  convA: number;
  convB: number;
  visitsA: number;
  visitsB: number;
  winner: 'A' | 'B' | 'None';
  createdAt: string;
  createdBy: string;
  source: IntegrationSource;
}

type IntegrationSource = '1Tech Academy LMS' | 'Qwikkie App' | 'Other';

interface IntegrationConfig {
  id: IntegrationSource;
  label: string;
  shortLabel: string;
  color: string;
  activeColor: string;
  badgeColor: string;
  icon: string;
  description: string;
}

const INTEGRATIONS: IntegrationConfig[] = [
  {
    id: '1Tech Academy LMS',
    label: '1Tech Academy LMS',
    shortLabel: '1Tech Academy',
    color: 'bg-purple-600',
    activeColor: 'bg-purple-600 text-white',
    badgeColor: 'bg-purple-100 text-purple-700 border border-purple-200',
    icon: 'AcademicCapIcon',
    description: 'Learning Management System analytics — course pages, enrollment funnels, student behavior',
  },
  {
    id: 'Qwikkie App',
    label: 'Qwikkie App',
    shortLabel: 'Qwikkie',
    color: 'bg-orange-500',
    activeColor: 'bg-orange-500 text-white',
    badgeColor: 'bg-orange-100 text-orange-700 border border-orange-200',
    icon: 'ShoppingBagIcon',
    description: 'E-commerce platform analytics — shop pages, cart behavior, checkout funnels',
  },
  {
    id: 'Other',
    label: 'Other Platforms',
    shortLabel: 'Other',
    color: 'bg-slate-500',
    activeColor: 'bg-slate-600 text-white',
    badgeColor: 'bg-slate-100 text-slate-700 border border-slate-200',
    icon: 'GlobeAltIcon',
    description: 'Additional integrated platforms and websites',
  },
];

const sourceHeatmapPages: Record<IntegrationSource, HeatmapPage[]> = {
  '1Tech Academy LMS': [],
  'Qwikkie App': [],
  'Other': [],
};

const sourceRecordings: Record<IntegrationSource, Array<{ id: string; visitor: string; page: string; duration: string; events: number; date: string }>> = {
  '1Tech Academy LMS': [],
  'Qwikkie App': [],
  'Other': [],
};

const GOALS = ['Conversion Rate', 'Click-Through Rate', 'Form Submissions', 'Time on Page', 'Scroll Depth', 'Bounce Rate Reduction'];

const initialTests: ABTest[] = [];

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

export default function PageSensePage() {
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [activeTab, setActiveTab] = useState<'heatmaps' | 'abtests' | 'recordings' | 'overview'>('overview');
  const [tests, setTests] = useState<ABTest[]>(initialTests);
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<ABTest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ABTest | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [sourceView, setSourceView] = useState<IntegrationSource>('1Tech Academy LMS');
  const [form, setForm] = useState({
    name: '',
    variantA: '',
    variantB: '',
    goal: 'Conversion Rate',
    url: '',
    status: 'Draft' as ABTest['status'],
    source: '1Tech Academy LMS' as IntegrationSource,
  });

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  const activeIntegration = INTEGRATIONS.find(i => i.id === sourceView)!;

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  function openCreate() {
    setEditTarget(null);
    setFormErrors({});
    setForm({ name: '', variantA: '', variantB: '', goal: 'Conversion Rate', url: '', status: 'Draft', source: sourceView });
    setShowModal(true);
  }

  function openEdit(t: ABTest) {
    setEditTarget(t);
    setFormErrors({});
    setForm({ name: t.name, variantA: t.variantA, variantB: t.variantB, goal: t.goal, url: t.url, status: t.status, source: t.source });
    setShowModal(true);
  }

  function validateForm() {
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = 'Test name is required';
    if (!form.variantA.trim()) errors.variantA = 'Variant A is required';
    if (!form.variantB.trim()) errors.variantB = 'Variant B is required';
    if (!form.url.trim()) errors.url = 'Target URL is required';
    return errors;
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) { setFormErrors(errors); return; }
    setFormErrors({});
    setSaving(true);
    setTimeout(() => {
      if (editTarget) {
        setTests(ts => ts.map(t => t.id === editTarget.id ? { ...t, name: form.name, variantA: form.variantA, variantB: form.variantB, goal: form.goal, url: form.url, status: form.status, source: form.source } : t));
        addToast(`A/B test "${form.name}" updated`);
      } else {
        const newId = `AB${String(tests.length + 1).padStart(3, '0')}`;
        const newTest: ABTest = {
          id: newId, name: form.name, variantA: form.variantA, variantB: form.variantB,
          goal: form.goal, url: form.url, status: form.status, convA: 0, convB: 0,
          visitsA: 0, visitsB: 0, winner: 'None',
          createdAt: new Date().toISOString().split('T')[0],
          createdBy: currentUser.name || 'Current User',
          source: form.source,
        };
        setTests(ts => [newTest, ...ts]);
        addToast(`A/B test "${form.name}" created for ${form.source}`);
      }
      setSaving(false);
      setShowModal(false);
    }, 600);
  }

  function handleDelete() {
    if (!deleteTarget) return;
    setTests(ts => ts.filter(t => t.id !== deleteTarget.id));
    addToast('A/B test deleted', 'info');
    setDeleteTarget(null);
  }

  function toggleTestStatus(t: ABTest) {
    const next = t.status === 'Running' ? 'Paused' : t.status === 'Paused' ? 'Running' : null;
    if (!next) return;
    setTests(ts => ts.map(x => x.id === t.id ? { ...x, status: next } : x));
    addToast(`Test "${t.name}" ${next === 'Running' ? 'resumed' : 'paused'}`);
  }

  function declareWinner(t: ABTest, winner: 'A' | 'B') {
    setTests(ts => ts.map(x => x.id === t.id ? { ...x, status: 'Completed', winner } : x));
    addToast(`Variant ${winner} declared winner for "${t.name}"`);
  }

  const sourcePages = sourceHeatmapPages[sourceView];
  const sourceTests = tests.filter(t => t.source === sourceView);
  const totalPageViews = sourcePages.reduce((s, p) => s + p.visits, 0);
  const avgBounceRate = sourcePages.length > 0
    ? (sourcePages.reduce((s, p) => s + p.bounceRate, 0) / sourcePages.length).toFixed(1)
    : '0.0';
  const activeTestsCount = sourceTests.filter(t => t.status === 'Running').length;
  const avgSessionMap: Record<IntegrationSource, string> = {
    '1Tech Academy LMS': '0m 00s',
    'Qwikkie App': '0m 00s',
    'Other': '0m 00s',
  };

  // Overview stats across all sources
  const allPageViews = Object.values(sourceHeatmapPages).flat().reduce((s, p) => s + p.visits, 0);
  const allActiveTests = tests.filter(t => t.status === 'Running').length;

  return (
    <AppLayout currentPath="/pagesense">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">PageSense</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Multi-platform user behavior analytics
            </p>
          </div>
          {activeTab !== 'overview' && (
            <button onClick={openCreate} className="btn-primary text-xs gap-1.5 flex items-center">
              <Icon name="PlusIcon" size={15} />
              New A/B Test
            </button>
          )}
        </div>

        {/* Integration Source Selector */}
        <div className="card border border-border p-4">
          <div className="flex items-center gap-2 mb-3">
            <Icon name="LinkIcon" size={15} className="text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data Source / Integration</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {INTEGRATIONS.map(integration => (
              <button
                key={integration.id}
                onClick={() => { setSourceView(integration.id); if (activeTab === 'overview') setActiveTab('heatmaps'); }}
                className={`flex items-start gap-3 p-3 rounded-lg border-2 transition-all text-left ${
                  sourceView === integration.id
                    ? `border-primary bg-primary/5`
                    : 'border-border hover:border-primary/40 hover:bg-muted/30'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${integration.badgeColor}`}>
                  <Icon name={integration.icon as Parameters<typeof Icon>[0]['name']} size={16} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-foreground truncate">{integration.label}</p>
                    {sourceView === integration.id && (
                      <span className="flex-shrink-0 w-2 h-2 rounded-full bg-green-500" />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{integration.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-muted rounded-lg p-1 w-fit">
          {([
            { key: 'overview', label: 'Overview' },
            { key: 'heatmaps', label: 'Heatmaps' },
            { key: 'abtests', label: `A/B Tests` },
            { key: 'recordings', label: 'Recordings' },
          ] as const).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${activeTab === tab.key ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Overview Tab — cross-platform summary */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Cross-platform stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Page Views (All)', value: allPageViews.toLocaleString(), icon: 'EyeIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
                { label: 'Active A/B Tests', value: String(allActiveTests), icon: 'BeakerIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
                { label: 'Connected Platforms', value: '0', icon: 'LinkIcon', color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Total A/B Tests', value: String(tests.length), icon: 'ChartBarIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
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

            {/* Per-platform summary cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {INTEGRATIONS.map(integration => {
                const pages = sourceHeatmapPages[integration.id];
                const views = pages.reduce((s, p) => s + p.visits, 0);
                const bounce = pages.length > 0
                  ? (pages.reduce((s, p) => s + p.bounceRate, 0) / pages.length).toFixed(1)
                  : '0.0';
                const activeT = tests.filter(t => t.source === integration.id && t.status === 'Running').length;
                return (
                  <div key={integration.id} className="card border border-border p-4 hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${integration.badgeColor}`}>
                        <Icon name={integration.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-foreground">{integration.label}</p>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${integration.badgeColor}`}>Connected</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Page Views</span>
                        <span className="font-semibold text-foreground">{views.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Avg Bounce Rate</span>
                        <span className={`font-semibold ${parseFloat(bounce) > 50 ? 'text-red-600' : parseFloat(bounce) > 35 ? 'text-amber-600' : 'text-green-600'}`}>{bounce}%</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Active A/B Tests</span>
                        <span className="font-semibold text-foreground">{activeT}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Pages Tracked</span>
                        <span className="font-semibold text-foreground">{pages.length}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => { setSourceView(integration.id); setActiveTab('heatmaps'); }}
                      className="mt-4 w-full text-xs text-primary hover:underline font-medium text-center"
                    >
                      View Details →
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Source-specific content */}
        {activeTab !== 'overview' && (
          <>
            {/* Source label banner */}
            <div className={`flex items-center gap-3 px-4 py-2.5 rounded-lg ${activeIntegration.badgeColor}`}>
              <Icon name={activeIntegration.icon as Parameters<typeof Icon>[0]['name']} size={16} />
              <span className="text-sm font-semibold">Data Source: {activeIntegration.label}</span>
              <span className="ml-auto text-xs opacity-75">{activeIntegration.description}</span>
            </div>

            {/* Stats — source-specific */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Page Views', value: totalPageViews.toLocaleString(), icon: 'EyeIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
                { label: 'Avg Session Time', value: avgSessionMap[sourceView], icon: 'ClockIcon', color: 'bg-green-50 border-green-200 text-green-700' },
                { label: 'Avg Bounce Rate', value: `${avgBounceRate}%`, icon: 'ArrowTrendingDownIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
                { label: 'Active A/B Tests', value: String(activeTestsCount), icon: 'BeakerIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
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

            {/* Tab content */}
            <div className="card border border-border">
              <div className="flex border-b border-border px-4 gap-4">
                {(['heatmaps', 'abtests', 'recordings'] as const).map(tab => (
                  <button key={tab} onClick={() => setActiveTab(tab)}
                    className={`py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                    {tab === 'heatmaps' ? 'Heatmaps & Behavior' : tab === 'abtests' ? `A/B Tests (${sourceTests.length})` : 'Session Recordings'}
                  </button>
                ))}
              </div>

              {activeTab === 'heatmaps' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Page</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Visits</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Time</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Bounce Rate</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Clicks</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Scroll Depth</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Source</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sourcePages.map(p => (
                        <tr key={p.page} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 font-medium text-foreground">{p.page}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-foreground">{p.visits.toLocaleString()}</td>
                          <td className="px-4 py-3 text-right text-muted-foreground">{p.avgTime}</td>
                          <td className="px-4 py-3 text-right">
                            <span className={p.bounceRate > 50 ? 'text-red-600 font-medium' : p.bounceRate > 35 ? 'text-amber-600 font-medium' : 'text-green-600 font-medium'}>
                              {p.bounceRate}%
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-foreground">{p.clicks.toLocaleString()}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 bg-muted rounded-full h-1.5 w-24">
                                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${p.scrollDepth}%` }} />
                              </div>
                              <span className="text-xs text-muted-foreground tabular-nums">{p.scrollDepth}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${activeIntegration.badgeColor}`}>
                              {activeIntegration.shortLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => addToast(`Heatmap view opened for ${p.page}`)} className="text-xs text-primary hover:underline font-medium">
                              View Heatmap
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sourcePages.length === 0 && (
                    <div className="p-8 text-center">
                      <Icon name="EyeIcon" size={32} className="text-muted-foreground mx-auto mb-3" />
                      <p className="text-sm font-medium text-foreground mb-1">No heatmap data for {sourceView}</p>
                      <p className="text-xs text-muted-foreground">Data will appear here once a live integration is connected.</p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'abtests' && (
                <div className="divide-y divide-border">
                  {sourceTests.length === 0 && (
                    <div className="p-8 text-center">
                      <Icon name="BeakerIcon" size={32} className="text-muted-foreground mx-auto mb-3" />
                      <p className="text-sm font-medium text-foreground mb-1">No A/B tests for {sourceView}</p>
                      <p className="text-xs text-muted-foreground mb-4">Create your first test to start optimizing your pages</p>
                      <button onClick={openCreate} className="btn-primary text-xs gap-1.5 flex items-center mx-auto">
                        <Icon name="PlusIcon" size={14} />
                        Create First Test
                      </button>
                    </div>
                  )}
                  {sourceTests.map(test => (
                    <div key={test.id} className="p-4 hover:bg-muted/30 transition-colors">
                      <div className="flex items-start justify-between gap-4 mb-3">
                        <div>
                          <div className="flex items-center gap-2 mb-0.5">
                            <p className="font-medium text-foreground">{test.name}</p>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${activeIntegration.badgeColor}`}>
                              {activeIntegration.shortLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs text-muted-foreground">{test.id}</span>
                            <span className="text-xs text-muted-foreground">·</span>
                            <span className="text-xs text-muted-foreground">Goal: {test.goal}</span>
                            <span className="text-xs text-muted-foreground">·</span>
                            <span className="text-xs text-muted-foreground">URL: {test.url}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">Created {test.createdAt} by {test.createdBy}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`badge ${test.status === 'Running' ? 'bg-green-100 text-green-700' : test.status === 'Paused' ? 'bg-amber-100 text-amber-700' : test.status === 'Draft' ? 'bg-gray-100 text-gray-600' : 'bg-blue-100 text-blue-700'}`}>{test.status}</span>
                          <div className="flex items-center gap-1">
                            {(test.status === 'Running' || test.status === 'Paused') && (
                              <button onClick={() => toggleTestStatus(test)} className="p-1.5 rounded hover:bg-muted transition-colors" title={test.status === 'Running' ? 'Pause' : 'Resume'}>
                                <Icon name={test.status === 'Running' ? 'PauseCircleIcon' : 'PlayCircleIcon'} size={14} className="text-muted-foreground" />
                              </button>
                            )}
                            <button onClick={() => openEdit(test)} className="p-1.5 rounded hover:bg-muted transition-colors" title="Edit">
                              <Icon name="PencilSquareIcon" size={14} className="text-muted-foreground" />
                            </button>
                            <button onClick={() => setDeleteTarget(test)} className="p-1.5 rounded hover:bg-red-50 transition-colors" title="Delete">
                              <Icon name="TrashIcon" size={14} className="text-muted-foreground hover:text-red-600" />
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { label: `Variant A: "${test.variantA}"`, conv: test.convA, visits: test.visitsA, isWinner: test.winner === 'A', key: 'A' as const },
                          { label: `Variant B: "${test.variantB}"`, conv: test.convB, visits: test.visitsB, isWinner: test.winner === 'B', key: 'B' as const },
                        ].map(v => (
                          <div key={v.label} className={`p-3 rounded-lg border ${v.isWinner ? 'border-green-300 bg-green-50' : 'border-border bg-muted/20'}`}>
                            <p className="text-xs font-medium text-foreground">{v.label}</p>
                            <div className="flex items-end gap-3 mt-1">
                              <div>
                                <p className="text-lg font-bold text-foreground">{v.conv > 0 ? `${v.conv}%` : '—'}</p>
                                <p className="text-xs text-muted-foreground">conversion rate</p>
                              </div>
                              {v.visits > 0 && (
                                <div>
                                  <p className="text-sm font-semibold text-foreground">{v.visits.toLocaleString()}</p>
                                  <p className="text-xs text-muted-foreground">visits</p>
                                </div>
                              )}
                            </div>
                            {v.isWinner && <span className="badge bg-green-100 text-green-700 mt-1">Winner</span>}
                            {test.status === 'Running' && !v.isWinner && v.conv > 0 && (
                              <button onClick={() => declareWinner(test, v.key)} className="mt-2 text-xs text-primary hover:underline font-medium block">
                                Declare Winner
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'recordings' && (
                <div className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Session Recordings — {sourceView}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Record and replay user sessions to understand behavior</p>
                    </div>
                    <button
                      onClick={() => { setRecordingEnabled(v => !v); addToast(recordingEnabled ? 'Session recording disabled' : 'Session recording enabled'); }}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors ${recordingEnabled ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${recordingEnabled ? 'bg-red-500 animate-pulse' : 'bg-gray-400'}`} />
                      <span className={`text-xs font-medium ${recordingEnabled ? 'text-red-700' : 'text-gray-600'}`}>{recordingEnabled ? 'Recording Active' : 'Recording Off'}</span>
                    </button>
                  </div>
                  <div className="space-y-3">
                    {sourceRecordings[sourceView].length === 0 && (
                      <div className="p-8 text-center border border-dashed border-border rounded-lg">
                        <Icon name="PlayCircleIcon" size={32} className="text-muted-foreground mx-auto mb-3" />
                        <p className="text-sm font-medium text-foreground mb-1">No session recordings for {sourceView}</p>
                        <p className="text-xs text-muted-foreground">Recordings will appear here once a live integration is connected.</p>
                      </div>
                    )}
                    {sourceRecordings[sourceView].map(rec => (
                      <div key={rec.id} className="flex items-center justify-between p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                        <div className="flex items-center gap-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${activeIntegration.badgeColor}`}>
                            {activeIntegration.shortLabel}
                          </span>
                          <div>
                            <p className="text-sm font-medium text-foreground">{rec.visitor}</p>
                            <p className="text-xs text-muted-foreground">{rec.page} · {rec.duration} · {rec.events} events · {rec.date}</p>
                          </div>
                        </div>
                        <button onClick={() => addToast(`Playing recording ${rec.id}`)} className="text-xs text-primary hover:underline font-medium flex items-center gap-1">
                          <Icon name="PlayCircleIcon" size={14} />
                          Play
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Create/Edit A/B Test Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit A/B Test' : 'New A/B Test'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Data Source / Integration *</label>
                <div className="grid grid-cols-3 gap-2">
                  {INTEGRATIONS.map(integration => (
                    <button
                      key={integration.id}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, source: integration.id }))}
                      className={`flex items-center gap-2 p-2 rounded-lg border-2 text-xs font-semibold transition-colors ${
                        form.source === integration.id ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      <Icon name={integration.icon as Parameters<typeof Icon>[0]['name']} size={13} />
                      {integration.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Test Name *</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Homepage CTA Button Test"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.name ? 'border-red-400' : 'border-border'}`}
                />
                {formErrors.name && <p className="text-xs text-red-600 mt-1">{formErrors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Variant A *</label>
                  <input value={form.variantA} onChange={e => setForm(f => ({ ...f, variantA: e.target.value }))} placeholder="e.g. Enroll Now"
                    className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.variantA ? 'border-red-400' : 'border-border'}`} />
                  {formErrors.variantA && <p className="text-xs text-red-600 mt-1">{formErrors.variantA}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Variant B *</label>
                  <input value={form.variantB} onChange={e => setForm(f => ({ ...f, variantB: e.target.value }))} placeholder="e.g. Start Learning Today"
                    className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.variantB ? 'border-red-400' : 'border-border'}`} />
                  {formErrors.variantB && <p className="text-xs text-red-600 mt-1">{formErrors.variantB}</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Goal / Metric</label>
                  <select value={form.goal} onChange={e => setForm(f => ({ ...f, goal: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {GOALS.map(g => <option key={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as ABTest['status'] }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {(['Draft', 'Running', 'Paused'] as const).map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Target URL *</label>
                <input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="e.g. /home or /courses"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.url ? 'border-red-400' : 'border-border'}`} />
                {formErrors.url && <p className="text-xs text-red-600 mt-1">{formErrors.url}</p>}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary text-xs">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary text-xs">
                  {saving ? 'Saving…' : editTarget ? 'Update Test' : 'Create Test'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h3 className="font-bold text-foreground mb-2">Delete A/B Test?</h3>
            <p className="text-sm text-muted-foreground mb-4">This will permanently delete &quot;{deleteTarget.name}&quot;. This action cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button onClick={handleDelete} className="btn-primary text-xs bg-red-600 hover:bg-red-700 border-red-600">Delete</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
