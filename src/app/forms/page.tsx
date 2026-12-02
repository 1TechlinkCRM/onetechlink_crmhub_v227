'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import FormBuilder from '@/components/builders/FormBuilder';
import { crmStore } from '@/lib/crmStore';
import {
  StoredForm, FormDesign, defaultFormDesign, loadCustomForms, upsertCustomForm,
  removeCustomForm, subscribeCustomForms, AUDIENCE_TAG_OPTIONS,
} from '@/lib/builderStore';

type FormStatus = 'Active' | 'Draft' | 'Archived';
type FormType = 'Lead Capture' | 'Survey' | 'Registration' | 'Contact' | 'Feedback';

interface CRMForm {
  id: string;
  name: string;
  type: FormType;
  status: FormStatus;
  submissions: number;
  conversionRate: string;
  brand: '1Tech Academy' | 'Qwikkie';
  createdAt: string;
  lastModified: string;
}

const statusColors: Record<FormStatus, string> = {
  Active: 'bg-green-100 text-green-700',
  Draft: 'bg-amber-100 text-amber-700',
  Archived: 'bg-gray-100 text-gray-500',
};

const typeColors: Record<FormType, string> = {
  'Lead Capture': 'bg-blue-100 text-blue-700',
  'Survey': 'bg-purple-100 text-purple-700',
  'Registration': 'bg-indigo-100 text-indigo-700',
  'Contact': 'bg-teal-100 text-teal-700',
  'Feedback': 'bg-orange-100 text-orange-700',
};

const mockForms: CRMForm[] = [];

const FORM_TYPES: FormType[] = ['Lead Capture', 'Survey', 'Registration', 'Contact', 'Feedback'];
const BRANDS = ['1Tech Academy', 'Qwikkie'] as const;
const CREATOR_ROLES = ['CRM Admin', 'Digital Marketing', 'Marketing', 'Head of Digital Media', 'Social Media Manager'];

type BuilderStep = 'closed' | 'design' | 'send';

export default function FormsPage() {
  const role = crmStore.currentUser.role;
  const [forms, setForms] = useState<CRMForm[]>(mockForms);
  const [customForms, setCustomForms] = useState<StoredForm[]>([]);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [brandView, setBrandView] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<CRMForm | null>(null);
  const [form, setForm] = useState({ name: '', type: 'Lead Capture' as FormType, status: 'Draft' as FormStatus, brand: '1Tech Academy' as '1Tech Academy' | 'Qwikkie' });

  // Builder state
  const [builderStep, setBuilderStep] = useState<BuilderStep>('closed');
  const [builderKind, setBuilderKind] = useState<'Form' | 'Survey'>('Form');
  const [builderId, setBuilderId] = useState<string | null>(null);
  const [builderName, setBuilderName] = useState('');
  const [builderBrand, setBuilderBrand] = useState<'1Tech Academy' | 'Qwikkie'>('1Tech Academy');
  const [builderTags, setBuilderTags] = useState<string[]>([]);
  const [builderDesign, setBuilderDesign] = useState<FormDesign>(defaultFormDesign('Form'));
  const [toast, setToast] = useState<string | null>(null);

  const canEdit = ['CRM Admin', 'Digital Marketing', 'Marketing'].includes(role);
  const canCreate = CREATOR_ROLES.includes(role);

  useEffect(() => {
    setCustomForms(loadCustomForms());
    return subscribeCustomForms(() => setCustomForms(loadCustomForms()));
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  const customAsRows: (CRMForm & { custom: StoredForm })[] = customForms.map(c => ({
    id: c.id,
    name: c.name,
    type: (c.kind === 'Survey' ? 'Survey' : 'Lead Capture') as FormType,
    status: c.status,
    submissions: c.submissions,
    conversionRate: c.sentTo > 0 ? `${((c.submissions / c.sentTo) * 100).toFixed(1)}%` : '—',
    brand: c.brand as '1Tech Academy' | 'Qwikkie',
    createdAt: c.createdAt,
    lastModified: c.lastModified,
    custom: c,
  }));

  const allRows: (CRMForm & { custom?: StoredForm })[] = [...customAsRows, ...forms];

  const filtered = allRows.filter((f) => {
    const matchBrand = f.brand === brandView;
    const matchSearch = f.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || f.status === filterStatus;
    return matchBrand && matchSearch && matchStatus;
  });

  const stats = {
    total: filtered.length,
    active: filtered.filter((f) => f.status === 'Active').length,
    totalSubmissions: filtered.reduce((a, f) => a + f.submissions, 0),
    drafts: filtered.filter((f) => f.status === 'Draft').length,
  };

  function openBuilder(kind: 'Form' | 'Survey', existing?: StoredForm) {
    setBuilderKind(kind);
    if (existing) {
      setBuilderId(existing.id);
      setBuilderName(existing.name);
      setBuilderBrand(existing.brand as '1Tech Academy' | 'Qwikkie');
      setBuilderTags(existing.audienceTags);
      setBuilderDesign(existing.design);
    } else {
      setBuilderId(null);
      setBuilderName('');
      setBuilderBrand(brandView);
      setBuilderTags([]);
      setBuilderDesign(defaultFormDesign(kind));
    }
    setBuilderStep('design');
  }

  function saveBuilder(status: 'Draft' | 'Active') {
    if (!builderName.trim()) { showToast('Please name your ' + builderKind.toLowerCase()); return; }
    const existing = customForms.find(c => c.id === builderId);
    const today = new Date().toISOString().slice(0, 10);
    const sending = status === 'Active';
    const recipientsEstimate = sending ? Math.max(builderTags.length, 1) * 120 : 0;
    const record: StoredForm = {
      id: builderId || `${builderKind === 'Survey' ? 'SVY' : 'FRM'}${Date.now()}`,
      name: builderName,
      kind: builderKind,
      status,
      brand: builderBrand,
      submissions: existing?.submissions ?? 0,
      sentTo: sending ? (existing?.sentTo || recipientsEstimate) : (existing?.sentTo ?? 0),
      audienceTags: builderTags,
      createdAt: existing?.createdAt || today,
      lastModified: today,
      design: builderDesign,
    };
    upsertCustomForm(record);
    showToast(sending
      ? `${builderKind} "${builderName}" sent to ${builderTags.length ? builderTags.join(', ') : 'your audience'}`
      : `${builderKind} saved as draft`);
    setBuilderStep('closed');
  }

  function openCreate() {
    setEditTarget(null);
    setForm({ name: '', type: 'Lead Capture', status: 'Draft', brand: brandView });
    setShowModal(true);
  }

  function openEdit(f: CRMForm) {
    setEditTarget(f);
    setForm({ name: f.name, type: f.type, status: f.status, brand: f.brand });
    setShowModal(true);
  }

  function handleSave() {
    if (!form.name.trim()) return;
    if (editTarget) {
      setForms((prev) => prev.map((f) => f.id === editTarget.id ? { ...f, ...form, lastModified: new Date().toISOString().slice(0, 10) } : f));
    } else {
      const newForm: CRMForm = {
        id: `FRM${Date.now()}`,
        name: form.name,
        type: form.type,
        status: form.status,
        submissions: 0,
        conversionRate: '—',
        brand: form.brand,
        createdAt: new Date().toISOString().slice(0, 10),
        lastModified: new Date().toISOString().slice(0, 10),
      };
      setForms((prev) => [newForm, ...prev]);
    }
    setShowModal(false);
  }

  function handleDelete(row: CRMForm & { custom?: StoredForm }) {
    if (row.custom) removeCustomForm(row.id);
    else setForms((prev) => prev.filter((f) => f.id !== row.id));
  }

  const inputCls = 'w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary';
  const rowActions = canEdit || canCreate;

  return (
    <AppLayout>
      {toast && (
        <div className="fixed top-4 right-4 z-[70] px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white bg-green-600">{toast}</div>
      )}
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Forms & Surveys</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Design, customise and send forms and surveys to your audience</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-border overflow-hidden">
              {BRANDS.map((b) => (
                <button key={b} onClick={() => setBrandView(b)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${brandView === b ? 'bg-primary text-white' : 'bg-card text-muted-foreground hover:bg-muted'}`}>
                  {b}
                </button>
              ))}
            </div>
            {canCreate && (
              <>
                <button onClick={() => openBuilder('Survey')} className="btn-secondary flex items-center gap-2 text-sm">
                  <Icon name="ClipboardDocumentListIcon" size={16} />
                  Create Survey
                </button>
                <button onClick={() => openBuilder('Form')} className="btn-primary flex items-center gap-2 text-sm">
                  <Icon name="PlusIcon" size={16} />
                  Create Form
                </button>
              </>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Forms', value: stats.total, icon: 'DocumentTextIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Active Forms', value: stats.active, icon: 'CheckCircleIcon', color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Total Submissions', value: stats.totalSubmissions.toLocaleString(), icon: 'InboxArrowDownIcon', color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Drafts', value: stats.drafts, icon: 'PencilSquareIcon', color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map((s) => (
            <div key={s.label} className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${s.bg} flex items-center justify-center flex-shrink-0`}>
                <Icon name={s.icon as Parameters<typeof Icon>[0]['name']} size={20} className={s.color} />
              </div>
              <div>
                <p className="text-xl font-bold text-foreground">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Icon name="MagnifyingGlassIcon" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="Search forms and surveys..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9 w-full text-sm" />
          </div>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input text-sm w-full sm:w-40">
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Draft">Draft</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        {/* Table */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Name</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Type</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                  <th className="text-right px-4 py-3 font-medium text-muted-foreground">Submissions</th>
                  <th className="text-right px-4 py-3 font-medium text-muted-foreground">Conv. Rate</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Last Modified</th>
                  {rowActions && <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 ? (
                  <tr><td colSpan={rowActions ? 7 : 6} className="text-center py-12 text-muted-foreground">No forms or surveys found</td></tr>
                ) : filtered.map((f) => (
                  <tr key={f.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <Icon name={f.type === 'Survey' ? 'ClipboardDocumentListIcon' : 'DocumentTextIcon'} size={16} className="text-primary" />
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{f.name}</p>
                          <p className="text-xs text-muted-foreground">{f.id}{f.custom ? ' · Custom design' : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[f.type]}`}>{f.type}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[f.status]}`}>{f.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-foreground">{f.submissions.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-foreground">{f.conversionRate}</td>
                    <td className="px-4 py-3 text-muted-foreground">{f.lastModified}</td>
                    {rowActions && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {f.custom ? (
                            <>
                              <button onClick={() => openBuilder(f.custom!.kind, f.custom)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Design & send" aria-label="Design and send">
                                <Icon name="PaperAirplaneIcon" size={15} />
                              </button>
                              <button onClick={() => handleDelete(f)} className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors" title="Delete" aria-label="Delete">
                                <Icon name="TrashIcon" size={15} />
                              </button>
                            </>
                          ) : canEdit ? (
                            <>
                              <button onClick={() => openEdit(f)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Edit" aria-label="Edit">
                                <Icon name="PencilSquareIcon" size={15} />
                              </button>
                              <button onClick={() => handleDelete(f)} className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors" title="Delete" aria-label="Delete">
                                <Icon name="TrashIcon" size={15} />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Full-screen builder */}
      {builderStep !== 'closed' && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-card">
            <button onClick={() => (builderStep === 'send' ? setBuilderStep('design') : setBuilderStep('closed'))} aria-label="Back" className="p-1.5 rounded hover:bg-muted">
              <Icon name={builderStep === 'send' ? 'ArrowLeftIcon' : 'XMarkIcon'} size={18} />
            </button>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${builderKind === 'Survey' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>{builderKind}</span>
            <input value={builderName} onChange={e => setBuilderName(e.target.value)} placeholder={`${builderKind} name`}
              className="flex-1 min-w-[160px] max-w-md px-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            <div className="ml-auto flex items-center gap-2">
              {builderStep === 'design' ? (
                <>
                  <button onClick={() => saveBuilder('Draft')} className="btn-secondary text-xs">Save Draft</button>
                  <button onClick={() => { if (!builderName.trim()) { showToast('Please name your ' + builderKind.toLowerCase()); return; } setBuilderStep('send'); }} className="btn-primary text-xs gap-1.5">
                    Next: Send
                    <Icon name="ArrowRightIcon" size={14} />
                  </button>
                </>
              ) : (
                <button onClick={() => saveBuilder('Active')} className="btn-primary text-xs gap-1.5">
                  <Icon name="PaperAirplaneIcon" size={14} />
                  Send to Audience
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {builderStep === 'design' ? (
              <div className="max-w-6xl mx-auto">
                <FormBuilder design={builderDesign} onChange={setBuilderDesign} kind={builderKind} />
              </div>
            ) : (
              <div className="max-w-2xl mx-auto space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Send {builderKind.toLowerCase()} to your audience</h2>
                  <p className="text-sm text-muted-foreground">Pick the brand and audience segments that should receive it.</p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand</label>
                  <select value={builderBrand} onChange={e => setBuilderBrand(e.target.value as '1Tech Academy' | 'Qwikkie')} className={inputCls}>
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
                <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
                  <Icon name="InformationCircleIcon" size={16} />
                  <p>The {builderKind.toLowerCase()} becomes <strong>Active</strong> and is shared with everyone matching the selected tags.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick edit modal for existing standard forms */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-semibold text-foreground">{editTarget ? 'Edit Form' : 'Create New Form'}</h2>
              <button onClick={() => setShowModal(false)} aria-label="Close" className="p-1.5 rounded hover:bg-muted">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Form Name *</label>
                <input type="text" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="input w-full text-sm" placeholder="Enter form name" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Type</label>
                <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as FormType }))} className="input w-full text-sm">
                  {FORM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Status</label>
                <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as FormStatus }))} className="input w-full text-sm">
                  <option value="Draft">Draft</option>
                  <option value="Active">Active</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Brand</label>
                <select value={form.brand} onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value as '1Tech Academy' | 'Qwikkie' }))} className="input w-full text-sm">
                  {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-border">
              <button onClick={() => setShowModal(false)} className="btn-ghost text-sm px-4 py-2">Cancel</button>
              <button onClick={handleSave} className="btn-primary text-sm px-4 py-2">{editTarget ? 'Save Changes' : 'Create Form'}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
