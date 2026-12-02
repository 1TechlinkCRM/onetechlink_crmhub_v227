'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import RichTextEditor from '@/components/RichTextEditor';
import { createClient } from '@/lib/supabase/client';
import { subscribeToSurveys } from '@/lib/supabase/crmService';
import FormBuilder from '@/components/builders/FormBuilder';
import {
  FormDesign, StoredForm, defaultFormDesign, loadCustomForms, upsertCustomForm,
  removeCustomForm, subscribeCustomForms, AUDIENCE_TAG_OPTIONS,
} from '@/lib/builderStore';

type BrandView = '1Tech Academy' | 'Qwikkie';

interface Survey {
  id: string;
  title: string;
  trigger: string;
  status: 'Active' | 'Closed' | 'Draft';
  responses: number;
  avgScore: number;
  lastResponse: string;
  brand: BrandView;
}

const fallbackSurveys: Survey[] = [];

const initialFeedback: Array<{ id: string; name: string; score: number; comment: string; time: string; survey: string }> = [];

const statusColors: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-100 text-gray-600',
  Draft: 'bg-amber-100 text-amber-700',
};

const TRIGGERS = ['Ticket Closed', 'Course Completed', 'Day 7 After Signup', 'Manual Send', 'Vendor Activated', 'Quarterly', 'Purchase Completed'];
const STATUSES: Survey['status'][] = ['Active', 'Closed', 'Draft'];
const BRANDS: BrandView[] = ['1Tech Academy', 'Qwikkie'];

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

export default function SurveysPage() {
  const [surveys, setSurveys] = useState<Survey[]>(fallbackSurveys);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'surveys' | 'feedback'>('surveys');
  const [filterStatus, setFilterStatus] = useState('All');
  const [brandView, setBrandView] = useState<BrandView>('1Tech Academy');
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Survey | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Survey | null>(null);
  const [sendTarget, setSendTarget] = useState<Survey | null>(null);
  const [saving, setSaving] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [form, setForm] = useState({ title: '', trigger: 'Manual Send', status: 'Draft' as Survey['status'], brand: '1Tech Academy' as BrandView, body: '' });

  // Survey builder (design / customise / send)
  const [customSurveys, setCustomSurveys] = useState<StoredForm[]>([]);
  const [builderStep, setBuilderStep] = useState<'closed' | 'design' | 'send'>('closed');
  const [builderId, setBuilderId] = useState<string | null>(null);
  const [builderName, setBuilderName] = useState('');
  const [builderBrand, setBuilderBrand] = useState<BrandView>('1Tech Academy');
  const [builderTags, setBuilderTags] = useState<string[]>([]);
  const [builderDesign, setBuilderDesign] = useState<FormDesign>(defaultFormDesign('Survey'));

  useEffect(() => {
    const load = () => setCustomSurveys(loadCustomForms().filter(f => f.kind === 'Survey'));
    load();
    return subscribeCustomForms(load);
  }, []);

  function openBuilder(existing?: StoredForm) {
    if (existing) {
      setBuilderId(existing.id);
      setBuilderName(existing.name);
      setBuilderBrand(existing.brand as BrandView);
      setBuilderTags(existing.audienceTags);
      setBuilderDesign(existing.design);
    } else {
      setBuilderId(null);
      setBuilderName('');
      setBuilderBrand(brandView);
      setBuilderTags([]);
      setBuilderDesign(defaultFormDesign('Survey'));
    }
    setBuilderStep('design');
  }

  function saveBuilder(status: 'Draft' | 'Active') {
    if (!builderName.trim()) { addToast('Please name your survey', 'error'); return; }
    const existing = customSurveys.find(c => c.id === builderId);
    const today = new Date().toISOString().slice(0, 10);
    const sending = status === 'Active';
    upsertCustomForm({
      id: builderId || `SVY${Date.now()}`,
      name: builderName,
      kind: 'Survey',
      status,
      brand: builderBrand,
      submissions: existing?.submissions ?? 0,
      sentTo: sending ? (existing?.sentTo || Math.max(builderTags.length, 1) * 120) : (existing?.sentTo ?? 0),
      audienceTags: builderTags,
      createdAt: existing?.createdAt || today,
      lastModified: today,
      design: builderDesign,
    });
    addToast(sending ? `Survey "${builderName}" sent to ${builderTags.length ? builderTags.join(', ') : 'your audience'}` : 'Survey saved as draft');
    setBuilderStep('closed');
  }

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const loadSurveys = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('surveys')
        .select('*')
        .order('created_at', { ascending: false });

      if (error || !data || data.length === 0) {
        setSurveys(fallbackSurveys);
      } else {
        setSurveys(data.map((s: any) => ({
          id: s.id || s.survey_number,
          title: s.title,
          trigger: s.trigger_event || s.trigger || 'Manual Send',
          status: s.status || 'Draft',
          responses: s.responses || 0,
          avgScore: s.avg_score || 0,
          lastResponse: s.last_response_at ? new Date(s.last_response_at).toLocaleDateString() : '—',
          brand: (s.brand as BrandView) || '1Tech Academy',
        })));
      }
    } catch {
      setSurveys(fallbackSurveys);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSurveys();
  }, [loadSurveys]);

  // Real-time subscription — all users see new/updated surveys immediately
  useEffect(() => {
    const unsub = subscribeToSurveys(() => {
      loadSurveys();
    });
    return unsub;
  }, [loadSurveys]);

  function openCreate() {
    setEditTarget(null);
    setForm({ title: '', trigger: 'Manual Send', status: 'Draft', brand: brandView, body: '' });
    setShowModal(true);
  }

  function openEdit(s: Survey) {
    setEditTarget(s);
    setForm({ title: s.title, trigger: s.trigger, status: s.status, brand: s.brand, body: (s as any).body || '' });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (editTarget) {
        const { error } = await supabase
          .from('surveys')
          .update({ title: form.title, trigger_event: form.trigger, status: form.status, brand: form.brand, updated_at: new Date().toISOString() })
          .eq('id', editTarget.id);

        if (error) {
          setSurveys(ss => ss.map(s => s.id === editTarget.id ? { ...s, ...form } : s));
        } else {
          await loadSurveys();
        }
        addToast('Survey updated');
      } else {
        const surveyNumber = `SV${String(Date.now()).slice(-6)}`;
        const { data, error } = await supabase
          .from('surveys')
          .insert({
            survey_number: surveyNumber,
            title: form.title,
            trigger_event: form.trigger,
            status: form.status,
            brand: form.brand,
            responses: 0,
            avg_score: 0,
            created_by: user?.id || null,
          })
          .select()
          .single();

        if (error) {
          const newId = `SV${String(surveys.length + 1).padStart(3, '0')}`;
          setSurveys(ss => [...ss, { id: newId, title: form.title, trigger: form.trigger, status: form.status, responses: 0, avgScore: 0, lastResponse: '—', brand: form.brand }]);
        } else {
          await loadSurveys();
        }
        addToast(`Survey "${form.title}" created`);
      }
    } catch (err) {
      if (editTarget) {
        setSurveys(ss => ss.map(s => s.id === editTarget.id ? { ...s, ...form } : s));
        addToast('Survey updated (local)');
      } else {
        const newId = `SV${String(surveys.length + 1).padStart(3, '0')}`;
        setSurveys(ss => [...ss, { id: newId, title: form.title, trigger: form.trigger, status: form.status, responses: 0, avgScore: 0, lastResponse: '—', brand: form.brand }]);
        addToast(`Survey "${form.title}" created (local)`);
      }
    } finally {
      setSaving(false);
      setShowModal(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const supabase = createClient();
      await supabase.from('surveys').delete().eq('id', deleteTarget.id);
    } catch { /* ignore */ }
    setSurveys(ss => ss.filter(s => s.id !== deleteTarget.id));
    addToast('Survey deleted', 'info');
    setDeleteTarget(null);
  }

  async function handleSend() {
    if (!sendTarget) return;
    try {
      const supabase = createClient();
      await supabase.from('surveys').update({ status: 'Active' }).eq('id', sendTarget.id);
    } catch { /* ignore */ }
    setSurveys(ss => ss.map(s => s.id === sendTarget.id ? { ...s, status: 'Active' } : s));
    addToast(`Survey "${sendTarget.title}" sent and activated`);
    setSendTarget(null);
  }

  async function toggleStatus(s: Survey) {
    const next = s.status === 'Active' ? 'Closed' : 'Active';
    try {
      const supabase = createClient();
      await supabase.from('surveys').update({ status: next }).eq('id', s.id);
    } catch { /* ignore */ }
    setSurveys(ss => ss.map(x => x.id === s.id ? { ...x, status: next } : x));
    addToast(`Survey ${next === 'Active' ? 'activated' : 'closed'}`);
  }

  const filtered = surveys.filter(s => {
    const matchStatus = filterStatus === 'All' || s.status === filterStatus;
    const matchBrand = s.brand === brandView;
    return matchStatus && matchBrand;
  });

  return (
    <AppLayout currentPath="/surveys">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand Toggle */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {BRANDS.map(brand => (
              <button
                key={brand}
                onClick={() => setBrandView(brand)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  brandView === brand
                    ? brand === '1Tech Academy' ? 'bg-yellow-500 text-white' : 'bg-purple-600 text-white' :'text-muted-foreground hover:text-foreground'
                }`}
              >
                {brand}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Surveys</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Customer feedback collection · {brandView}</p>
          </div>
          <button onClick={() => openBuilder()} className="btn-primary text-xs gap-1.5">
            <Icon name="PlusIcon" size={15} />
            Create Survey
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Active Surveys', value: filtered.filter(s => s.status === 'Active').length.toString(), icon: 'ClipboardDocumentListIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Total Responses', value: filtered.reduce((s, sv) => s + sv.responses, 0).toLocaleString(), icon: 'ChatBubbleLeftRightIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Avg CSAT Score', value: '4.2 / 5', icon: 'StarIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Response Rate', value: '68.4%', icon: 'ArrowTrendingUpIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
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

        {/* Tabs */}
        <div className="card border border-border">
          <div className="flex border-b border-border px-4 gap-4">
            {(['surveys', 'feedback'] as const).map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`py-3 text-sm font-medium border-b-2 transition-colors capitalize ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                {tab === 'surveys' ? `Surveys — ${brandView}` : 'Recent Feedback'}
              </button>
            ))}
          </div>

          {activeTab === 'surveys' && (
            <>
              <div className="p-4 border-b border-border flex items-center gap-2">
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                  className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                  <option value="All">All Status</option>
                  {STATUSES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              {loading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading surveys...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Survey</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Trigger</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Responses</th>
                        <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Avg Score</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Last Response</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {customSurveys
                        .filter(c => c.brand === brandView && (filterStatus === 'All' || c.status === filterStatus))
                        .map(c => (
                          <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3 font-medium text-foreground">
                              {c.name}
                              <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-purple-50 text-purple-700">Custom design</span>
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">{c.audienceTags.length ? c.audienceTags.slice(0, 2).join(', ') : 'Manual Send'}</td>
                            <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[c.status] || statusColors.Draft}`}>{c.status}</span></td>
                            <td className="px-4 py-3 text-right text-muted-foreground">{c.submissions.toLocaleString()}</td>
                            <td className="px-4 py-3 text-right text-muted-foreground">—</td>
                            <td className="px-4 py-3 text-muted-foreground">{c.lastModified}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                <button onClick={() => openBuilder(c)} aria-label="Design and send survey" className="p-1.5 rounded hover:bg-blue-50 transition-colors text-muted-foreground hover:text-blue-600">
                                  <Icon name="PaperAirplaneIcon" size={14} />
                                </button>
                                <button onClick={() => { removeCustomForm(c.id); addToast('Survey deleted', 'info'); }} aria-label="Delete survey" className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                                  <Icon name="TrashIcon" size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      {filtered.length === 0 && customSurveys.filter(c => c.brand === brandView).length === 0 ? (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">No surveys found for {brandView}</td></tr>
                      ) : filtered.map(s => (
                        <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 font-medium text-foreground">{s.title}</td>
                          <td className="px-4 py-3 text-muted-foreground">{s.trigger}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[s.status]}`}>{s.status}</span>
                          </td>
                          <td className="px-4 py-3 text-right text-muted-foreground">{s.responses.toLocaleString()}</td>
                          <td className="px-4 py-3 text-right text-muted-foreground">{s.avgScore > 0 ? s.avgScore.toFixed(1) : '—'}</td>
                          <td className="px-4 py-3 text-muted-foreground">{s.lastResponse}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <button onClick={() => openEdit(s)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                                <Icon name="PencilIcon" size={14} />
                              </button>
                              <button onClick={() => toggleStatus(s)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                                <Icon name={s.status === 'Active' ? 'PauseIcon' : 'PlayIcon'} size={14} />
                              </button>
                              <button onClick={() => setSendTarget(s)} className="p-1.5 rounded hover:bg-blue-50 transition-colors text-muted-foreground hover:text-blue-600">
                                <Icon name="PaperAirplaneIcon" size={14} />
                              </button>
                              <button onClick={() => setDeleteTarget(s)} className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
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
            </>
          )}

          {activeTab === 'feedback' && (
            <div className="divide-y divide-border">
              {initialFeedback.map(fb => (
                <div key={fb.id} className="p-4 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                    {fb.name.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-sm text-foreground">{fb.name}</span>
                      <div className="flex items-center gap-0.5">
                        {[1,2,3,4,5].map(i => (
                          <Icon key={i} name="StarIcon" size={12} className={i <= fb.score ? 'text-amber-400' : 'text-muted'} />
                        ))}
                      </div>
                      <span className="text-xs text-muted-foreground">{fb.survey}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{fb.comment}</p>
                    <p className="text-xs text-muted-foreground mt-1">{fb.time}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full-screen survey builder */}
      {builderStep !== 'closed' && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-card">
            <button onClick={() => (builderStep === 'send' ? setBuilderStep('design') : setBuilderStep('closed'))} aria-label="Back" className="p-1.5 rounded hover:bg-muted">
              <Icon name={builderStep === 'send' ? 'ArrowLeftIcon' : 'XMarkIcon'} size={18} />
            </button>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">Survey</span>
            <input value={builderName} onChange={e => setBuilderName(e.target.value)} placeholder="Survey name"
              className="flex-1 min-w-[160px] max-w-md px-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            <div className="ml-auto flex items-center gap-2">
              {builderStep === 'design' ? (
                <>
                  <button onClick={() => saveBuilder('Draft')} className="btn-secondary text-xs">Save Draft</button>
                  <button onClick={() => { if (!builderName.trim()) { addToast('Please name your survey', 'error'); return; } setBuilderStep('send'); }} className="btn-primary text-xs gap-1.5">
                    Next: Send <Icon name="ArrowRightIcon" size={14} />
                  </button>
                </>
              ) : (
                <button onClick={() => saveBuilder('Active')} className="btn-primary text-xs gap-1.5">
                  <Icon name="PaperAirplaneIcon" size={14} /> Send to Audience
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {builderStep === 'design' ? (
              <div className="max-w-6xl mx-auto">
                <FormBuilder design={builderDesign} onChange={setBuilderDesign} kind="Survey" />
              </div>
            ) : (
              <div className="max-w-2xl mx-auto space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Send survey to your audience</h2>
                  <p className="text-sm text-muted-foreground">Pick the brand and audience segments that should receive it.</p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand</label>
                  <select value={builderBrand} onChange={e => setBuilderBrand(e.target.value as BrandView)}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-muted-foreground">Audience tags</label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={builderTags.length === AUDIENCE_TAG_OPTIONS.length}
                        onChange={() => setBuilderTags(builderTags.length === AUDIENCE_TAG_OPTIONS.length ? [] : [...AUDIENCE_TAG_OPTIONS])} />
                      <span className="text-xs text-muted-foreground">Select All</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2 p-3 border border-border rounded-lg bg-muted/20">
                    {AUDIENCE_TAG_OPTIONS.map(tag => (
                      <label key={tag} className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={builderTags.includes(tag)}
                          onChange={() => setBuilderTags(t => t.includes(tag) ? t.filter(x => x !== tag) : [...t, tag])} />
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${builderTags.includes(tag) ? 'bg-primary text-white border-primary' : 'border-border text-muted-foreground'}`}>{tag}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit Survey' : 'Create Survey'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              {/* Brand dropdown */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                <select
                  value={form.brand}
                  onChange={e => setForm(f => ({ ...f, brand: e.target.value as BrandView }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Survey Title *</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Post-Support Satisfaction Survey"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Body / Content</label>
                <RichTextEditor
                  value={form.body}
                  onChange={val => setForm(f => ({ ...f, body: val }))}
                  placeholder="Describe the survey purpose or add introductory text..."
                  rows={4}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Trigger Event</label>
                  <select value={form.trigger} onChange={e => setForm(f => ({ ...f, trigger: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {TRIGGERS.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                  <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as Survey['status'] }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary text-sm">
                  {saving ? 'Saving...' : editTarget ? 'Update' : 'Create'}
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
            <h2 className="text-lg font-bold text-foreground mb-2">Delete Survey</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to delete <strong>{deleteTarget.title}</strong>?</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleDelete} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Send Confirm */}
      {sendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Send Survey</h2>
            <p className="text-sm text-muted-foreground mb-5">Send <strong>{sendTarget.title}</strong> to all eligible contacts?</p>
            <div className="flex gap-3">
              <button onClick={() => setSendTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleSend} className="flex-1 btn-primary text-sm">Send Now</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
