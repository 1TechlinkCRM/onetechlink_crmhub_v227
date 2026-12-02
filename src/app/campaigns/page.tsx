'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import RichTextEditor from '@/components/RichTextEditor';
import CampaignDesigner from '@/components/builders/CampaignDesigner';
import {
  fetchCampaigns, upsertCampaign, deleteCampaign,
  subscribeToCampaigns, exportToCSV, CampaignRow,
} from '@/lib/supabase/crmService';
import {
  CampaignDesign, defaultDesign, serializeDesign, parseDesign, AUDIENCE_TAG_OPTIONS,
  upsertLandingPage, removeLandingPage, loadLandingPages, slugify, StoredLandingPage,
} from '@/lib/builderStore';

type BrandView = '1Tech Academy' | 'Qwikkie';
type CampaignKind = 'Email' | 'Newsletter' | 'Landing Page';

const statusColors: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Draft: 'bg-gray-100 text-gray-600',
  Completed: 'bg-blue-100 text-blue-700',
  Paused: 'bg-amber-100 text-amber-700',
};

const typeColors: Record<string, string> = {
  Newsletter: 'bg-purple-100 text-purple-700',
  Email: 'bg-blue-100 text-blue-700',
  'Landing Page': 'bg-emerald-100 text-emerald-700',
  Promotional: 'bg-pink-100 text-pink-700',
  Onboarding: 'bg-teal-100 text-teal-700',
  'Follow-up': 'bg-orange-100 text-orange-700',
  Announcement: 'bg-sky-100 text-sky-700',
};

const TYPES = ['Email', 'Newsletter', 'Landing Page', 'Promotional', 'Onboarding', 'Follow-up', 'Announcement'] as const;
const STATUSES = ['Active', 'Draft', 'Completed', 'Paused'] as const;
const BRANDS: BrandView[] = ['1Tech Academy', 'Qwikkie'];
const AUDIENCE_TAGS = AUDIENCE_TAG_OPTIONS;

const KIND_OPTIONS: { kind: CampaignKind; title: string; desc: string; icon: string; color: string }[] = [
  { kind: 'Email', title: 'Email', desc: 'A focused one-off email with headline, copy and a call-to-action button.', icon: 'EnvelopeIcon', color: 'bg-blue-50 text-blue-600' },
  { kind: 'Newsletter', title: 'Newsletter', desc: 'A rich multi-section newsletter with images, columns and updates.', icon: 'NewspaperIcon', color: 'bg-purple-50 text-purple-600' },
  { kind: 'Landing Page', title: 'Landing Page', desc: 'A designed web page with signup form. Appears in Landing Pages for tracking.', icon: 'GlobeAltIcon', color: 'bg-emerald-50 text-emerald-600' },
];

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' }

type Step = 'closed' | 'choose' | 'design' | 'audience' | 'classic';

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [brandView, setBrandView] = useState<BrandView>('1Tech Academy');
  const [step, setStep] = useState<Step>('closed');
  const [editTarget, setEditTarget] = useState<CampaignRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampaignRow | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [saving, setSaving] = useState(false);
  const [design, setDesign] = useState<CampaignDesign>(defaultDesign('Email'));
  const [form, setForm] = useState({
    name: '',
    type: 'Email' as typeof TYPES[number],
    status: 'Draft' as typeof STATUSES[number],
    sentDate: '',
    brand: '1Tech Academy' as BrandView,
    body: '',
    audienceTags: [] as string[],
  });

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await fetchCampaigns({
      status: filterStatus !== 'All' ? filterStatus : undefined,
      type: filterType !== 'All' ? filterType : undefined,
    });
    setCampaigns(data);
    setLoading(false);
  }, [filterStatus, filterType]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const unsub = subscribeToCampaigns(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadData();
    });
    return unsub;
  }, [loadData]);

  function openCreate() {
    setEditTarget(null);
    setForm({ name: '', type: 'Email', status: 'Draft', sentDate: '', brand: brandView, body: '', audienceTags: [] });
    setStep('choose');
  }

  function chooseKind(kind: CampaignKind) {
    setDesign(defaultDesign(kind));
    setForm(f => ({ ...f, type: kind }));
    setStep('design');
  }

  function openEdit(c: CampaignRow) {
    setEditTarget(c);
    const parsed = parseDesign((c as any).body);
    setForm({
      name: c.name,
      type: c.campaign_type as typeof TYPES[number],
      status: c.status as typeof STATUSES[number],
      sentDate: c.sent_date || '',
      brand: ((c as any).brand as BrandView) || '1Tech Academy',
      body: parsed ? '' : ((c as any).body || ''),
      audienceTags: (c as any).audience_tags || [],
    });
    if (parsed) {
      setDesign(parsed);
      setStep('design');
    } else {
      setStep('classic');
    }
  }

  function toggleAudienceTag(tag: string) {
    setForm(f => ({
      ...f,
      audienceTags: f.audienceTags.includes(tag) ? f.audienceTags.filter(t => t !== tag) : [...f.audienceTags, tag],
    }));
  }

  function toggleAllAudienceTags() {
    setForm(f => ({ ...f, audienceTags: f.audienceTags.length === AUDIENCE_TAGS.length ? [] : [...AUDIENCE_TAGS] }));
  }

  function syncLandingPage(campaignNumber: string, status: string) {
    const existing = loadLandingPages().find(p => p.campaignNumber === campaignNumber);
    const slug = design.slug || slugify(form.name) || campaignNumber.toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const page: StoredLandingPage = {
      id: existing?.id || design.landingPageId || `LP${Date.now()}`,
      name: form.name,
      url: `/lp/${slug}`,
      status: status === 'Active' ? 'Published' : 'Draft',
      visits: existing?.visits ?? 0,
      conversions: existing?.conversions ?? 0,
      brand: form.brand,
      campaign: form.name,
      campaignNumber,
      source: 'Campaign',
      createdAt: existing?.createdAt || today,
      lastModified: today,
      template: 'lead-gen',
      design: { ...design, slug },
    };
    upsertLandingPage(page);
    return page.id;
  }

  async function handleSave(e?: React.FormEvent, override?: { status: typeof STATUSES[number]; sentDate?: string }) {
    e?.preventDefault();
    if (!form.name.trim()) { addToast('Please enter a campaign name', 'error'); return; }
    setSaving(true);
    const isDesigned = step === 'design' || step === 'audience';
    const number = editTarget?.campaign_number || `C${Date.now()}`;
    const effStatus = override?.status ?? form.status;
    const effSentDate = override?.sentDate ?? form.sentDate;
    let finalDesign = design;
    if (isDesigned && design.kind === 'Landing Page') {
      const lpId = syncLandingPage(number, effStatus);
      finalDesign = { ...design, landingPageId: lpId, slug: design.slug || slugify(form.name) };
    }
    const body = isDesigned ? serializeDesign(finalDesign) : form.body;
    const payload: any = {
      campaign_number: number,
      name: form.name,
      campaign_type: form.type,
      status: effStatus,
      sent_date: effSentDate || undefined,
      brand: form.brand,
      body,
      audience_tags: form.audienceTags,
    };
    if (!editTarget) { payload.recipients = 0; payload.open_rate = 0; payload.click_rate = 0; }
    const res = await upsertCampaign(payload);
    setSaving(false);
    if (!res) { addToast('Could not save campaign. Please try again.', 'error'); return; }
    addToast(editTarget ? `Campaign "${form.name}" updated` : form.type === 'Landing Page'
      ? `Landing page campaign "${form.name}" created — see it in Landing Pages` : `Campaign "${form.name}" created`);
    setStep('closed');
    loadData();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const lp = loadLandingPages().find(p => p.campaignNumber === deleteTarget.campaign_number);
    if (lp) removeLandingPage(lp.id);
    await deleteCampaign(deleteTarget.id);
    addToast(`Campaign "${deleteTarget.name}" deleted`, 'info');
    setDeleteTarget(null);
    loadData();
  }

  async function toggleStatus(c: CampaignRow) {
    const next = c.status === 'Active' ? 'Paused' : c.status === 'Paused' ? 'Active' : null;
    if (!next) return;
    await upsertCampaign({ campaign_number: c.campaign_number, status: next });
    const lp = loadLandingPages().find(p => p.campaignNumber === c.campaign_number);
    if (lp) upsertLandingPage({ ...lp, status: next === 'Active' ? 'Published' : 'Draft' });
    addToast(`"${c.name}" ${next === 'Active' ? 'activated' : 'paused'}`);
    loadData();
  }

  const filtered = campaigns.filter(c => {
    const matchSearch = c.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || c.status === filterStatus;
    const matchType = filterType === 'All' || c.campaign_type === filterType;
    const matchBrand = ((c as any).brand || '1Tech Academy') === brandView;
    return matchSearch && matchStatus && matchType && matchBrand;
  });

  const totalSent = filtered.filter(c => c.status !== 'Draft').reduce((s, c) => s + c.recipients, 0);
  const openRateArr = filtered.filter(c => c.open_rate > 0);
  const avgOpen = openRateArr.length ? (openRateArr.reduce((s, c) => s + c.open_rate, 0) / openRateArr.length).toFixed(1) : '0';

  function handleExport() {
    const rows = filtered.map(c => ({
      ID: c.campaign_number,
      Name: c.name,
      Type: c.campaign_type,
      Status: c.status,
      Brand: (c as any).brand || brandView,
      Recipients: c.recipients,
      'Open Rate (%)': c.open_rate,
      'Click Rate (%)': c.click_rate,
      'Sent Date': c.sent_date || '—',
      'Audience Tags': ((c as any).audience_tags || []).join(', '),
    }));
    exportToCSV(rows, 'campaigns_report');
    addToast('Export downloaded');
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary';

  const audiencePicker = (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className="text-xs font-semibold text-muted-foreground">Target Audience Tags</label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={form.audienceTags.length === AUDIENCE_TAGS.length} onChange={toggleAllAudienceTags} className="rounded border-border text-primary focus:ring-primary" />
          <span className="text-xs text-muted-foreground">Select All</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-2 p-3 border border-border rounded-lg bg-muted/20">
        {AUDIENCE_TAGS.map(tag => (
          <label key={tag} className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.audienceTags.includes(tag)} onChange={() => toggleAudienceTag(tag)} className="rounded border-border text-primary focus:ring-primary" />
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${form.audienceTags.includes(tag) ? 'bg-primary text-white border-primary' : 'border-border text-muted-foreground'}`}>{tag}</span>
          </label>
        ))}
      </div>
      {form.audienceTags.length > 0 && (
        <p className="text-xs text-muted-foreground mt-1">{form.audienceTags.length} tag{form.audienceTags.length > 1 ? 's' : ''} selected — campaign will target all audience members with these tags</p>
      )}
    </div>
  );

  return (
    <AppLayout currentPath="/campaigns">
      <div className="fixed top-4 right-4 z-[70] space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Brand:</span>
          <select value={brandView} onChange={e => setBrandView(e.target.value as BrandView)}
            className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
            {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Campaigns</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Email, newsletter and landing page campaigns · {brandView}</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export CSV
            </button>
            <button onClick={openCreate} className="btn-primary text-xs gap-1.5">
              <Icon name="PlusIcon" size={15} />
              New Campaign
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Campaigns', value: filtered.length.toString(), icon: 'EnvelopeIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Active', value: filtered.filter(c => c.status === 'Active').length.toString(), icon: 'BoltIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Total Sent', value: totalSent.toLocaleString(), icon: 'PaperAirplaneIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Avg Open Rate', value: `${avgOpen}%`, icon: 'EnvelopeOpenIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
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

        <div className="card border border-border">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-foreground">All Campaigns — {brandView}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={filterType} onChange={e => setFilterType(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Types</option>
                {TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search campaigns..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-48" />
              </div>
            </div>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading campaigns...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Campaign</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Type</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Audience Tags</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Recipients</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Open Rate</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Click Rate</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Sent Date</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.length === 0 ? (
                    <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">No campaigns found for {brandView}</td></tr>
                  ) : filtered.map(c => (
                    <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div>
                          <p className="font-medium text-foreground">{c.name}</p>
                          <p className="text-xs text-muted-foreground">{c.campaign_number}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[c.campaign_type] || 'bg-gray-100 text-gray-600'}`}>{c.campaign_type}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[c.status] || 'bg-gray-100 text-gray-600'}`}>{c.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {((c as any).audience_tags || []).slice(0, 2).map((tag: string) => (
                            <span key={tag} className="px-1.5 py-0.5 rounded text-xs bg-purple-50 text-purple-700">{tag}</span>
                          ))}
                          {((c as any).audience_tags || []).length > 2 && (
                            <span className="text-xs text-muted-foreground">+{((c as any).audience_tags || []).length - 2}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-muted-foreground">{c.recipients.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">{c.open_rate}%</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">{c.click_rate}%</td>
                      <td className="px-4 py-3 text-muted-foreground">{c.sent_date || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={() => openEdit(c)} aria-label="Edit campaign" className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                            <Icon name="PencilIcon" size={14} />
                          </button>
                          <button onClick={() => toggleStatus(c)} aria-label="Toggle status" className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                            <Icon name={c.status === 'Active' ? 'PauseIcon' : 'PlayIcon'} size={14} />
                          </button>
                          <button onClick={() => setDeleteTarget(c)} aria-label="Delete campaign" className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                            <Icon name="TrashIcon" size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Step 1: Choose campaign type */}
      {step === 'choose' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-3xl p-6">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-bold text-foreground">Create a campaign</h2>
              <button onClick={() => setStep('closed')} aria-label="Close" className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <p className="text-sm text-muted-foreground mb-5">Choose what you want to create, then design and customise it.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {KIND_OPTIONS.map(o => (
                <button key={o.kind} onClick={() => chooseKind(o.kind)}
                  className="text-left p-4 rounded-xl border-2 border-border hover:border-primary hover:shadow-md transition-all">
                  <div className={`w-11 h-11 rounded-lg flex items-center justify-center mb-3 ${o.color}`}>
                    <Icon name={o.icon as Parameters<typeof Icon>[0]['name']} size={22} />
                  </div>
                  <p className="font-semibold text-foreground">{o.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">{o.desc}</p>
                </button>
              ))}
            </div>
            <div className="mt-5 text-center">
              <button onClick={() => { setForm(f => ({ ...f, type: 'Promotional' })); setStep('classic'); }} className="text-xs text-muted-foreground hover:text-primary underline">
                Or write a simple text-only message
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Designer (full screen) */}
      {(step === 'design' || step === 'audience') && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-card">
            <button onClick={() => (step === 'audience' ? setStep('design') : setStep('closed'))} aria-label="Back" className="p-1.5 rounded hover:bg-muted">
              <Icon name={step === 'audience' ? 'ArrowLeftIcon' : 'XMarkIcon'} size={18} />
            </button>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[design.kind]}`}>{design.kind}</span>
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Campaign name"
              className="flex-1 min-w-[160px] max-w-md px-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            <div className="ml-auto flex items-center gap-2">
              {step === 'design' ? (
                <button onClick={() => { if (!form.name.trim()) { addToast('Please enter a campaign name', 'error'); return; } setStep('audience'); }} className="btn-primary text-xs gap-1.5">
                  Next: Audience & Send
                  <Icon name="ArrowRightIcon" size={14} />
                </button>
              ) : (
                <>
                  <button onClick={() => handleSave(undefined, { status: 'Draft' })} disabled={saving} className="btn-secondary text-xs">Save as Draft</button>
                  <button onClick={() => handleSave(undefined, { status: 'Active', sentDate: form.sentDate || new Date().toISOString().slice(0, 10) })} disabled={saving} className="btn-primary text-xs gap-1.5">
                    <Icon name="PaperAirplaneIcon" size={14} />
                    {saving ? 'Saving...' : design.kind === 'Landing Page' ? 'Publish' : 'Send / Launch'}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {step === 'design' ? (
              <div className="max-w-6xl mx-auto space-y-4">
                {design.kind !== 'Landing Page' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1">Subject line</label>
                      <input className={inputCls} value={design.subject} onChange={e => setDesign({ ...design, subject: e.target.value })} placeholder="e.g. Our latest course updates" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1">Preview text</label>
                      <input className={inputCls} value={design.preheader} onChange={e => setDesign({ ...design, preheader: e.target.value })} placeholder="Short summary shown in the inbox" />
                    </div>
                  </div>
                ) : (
                  <div className="max-w-md">
                    <label className="block text-xs font-semibold text-muted-foreground mb-1">Page URL slug</label>
                    <div className="flex items-center gap-1 text-sm">
                      <span className="text-muted-foreground">/lp/</span>
                      <input className={inputCls} value={design.slug ?? slugify(form.name)} onChange={e => setDesign({ ...design, slug: slugify(e.target.value) })} placeholder="my-landing-page" />
                    </div>
                  </div>
                )}
                <CampaignDesigner design={design} onChange={setDesign} />
              </div>
            ) : (
              <div className="max-w-2xl mx-auto space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Audience & delivery</h2>
                  <p className="text-sm text-muted-foreground">Choose who receives this {design.kind.toLowerCase()} and set the brand.</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand</label>
                    <select value={form.brand} onChange={e => setForm(f => ({ ...f, brand: e.target.value as BrandView }))} className={inputCls}>
                      {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Send date</label>
                    <input type="date" value={form.sentDate} onChange={e => setForm(f => ({ ...f, sentDate: e.target.value }))} className={inputCls} />
                  </div>
                </div>
                {audiencePicker}
                {design.kind === 'Landing Page' && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                    <Icon name="GlobeAltIcon" size={16} />
                    <p>Publishing adds this page to the <strong>Landing Pages</strong> section automatically, where you can monitor visits and conversions.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Classic text-only editor (legacy / simple messages) */}
      {step === 'classic' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-2xl mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit Campaign' : 'New Text Campaign'}</h2>
              <button onClick={() => setStep('closed')} aria-label="Close" className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                <select value={form.brand} onChange={e => setForm(f => ({ ...f, brand: e.target.value as BrandView }))} className={inputCls}>
                  {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Campaign Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Q4 Newsletter" className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Body / Content</label>
                <RichTextEditor value={form.body} onChange={html => setForm(f => ({ ...f, body: html }))} placeholder="Write your campaign message here..." rows={5} />
              </div>
              {audiencePicker}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Type</label>
                  <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as typeof TYPES[number] }))} className={inputCls}>
                    {TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as typeof STATUSES[number] }))} className={inputCls}>
                    {STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Sent Date</label>
                <input type="date" value={form.sentDate} onChange={e => setForm(f => ({ ...f, sentDate: e.target.value }))} className={inputCls} />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setStep('closed')} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary text-sm flex items-center justify-center gap-1.5">
                  <Icon name="PaperAirplaneIcon" size={14} />
                  {editTarget ? 'Update' : 'Send'}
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
            <h2 className="text-lg font-bold text-foreground mb-2">Delete Campaign</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to delete <strong>{deleteTarget.name}</strong>? This cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleDelete} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
