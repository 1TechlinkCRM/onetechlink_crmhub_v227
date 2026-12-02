'use client';
import React, { useState, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { exportToCSV } from '@/lib/supabase/crmService';

type BrandView = '1Tech Academy' | 'Qwikkie';
type SubscriptionStatus = 'Subscribed' | 'Unsubscribed' | 'Pending' | 'Cleaned';

interface AudienceMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  brand: BrandView;
  source: string;
  tags: string[];
  subscriptionStatus: SubscriptionStatus;
  consentGiven: boolean;
  consentDate: string;
  createdAt: string;
}

const BRANDS: BrandView[] = ['1Tech Academy', 'Qwikkie'];
const SOURCES = ['Website', 'Social Media', 'Campaign', 'Referral', 'Direct', 'Landing Page', 'Form', 'Import'];
const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['Subscribed', 'Unsubscribed', 'Pending', 'Cleaned'];
const TAG_OPTIONS = ['VIP', 'Hot Lead', 'Newsletter', 'Course Interest', 'Promo', 'Re-engage', 'New', 'Loyal'];

const statusColors: Record<SubscriptionStatus, string> = {
  Subscribed: 'bg-green-100 text-green-700',
  Unsubscribed: 'bg-red-100 text-red-700',
  Pending: 'bg-amber-100 text-amber-700',
  Cleaned: 'bg-gray-100 text-gray-600',
};

const initialAudience: AudienceMember[] = [];

interface Toast { id: number; msg: string; type: 'success' | 'error' | 'info' }

interface ImportRow {
  name: string;
  email: string;
  phone: string;
  brand: string;
  source: string;
  tags: string;
  subscriptionStatus: string;
  consentGiven: string;
  consentDate: string;
  _valid: boolean;
  _error?: string;
  _action?: 'create' | 'update';
}

// Minimal CSV/Excel-like parser (handles .csv and .xlsx via text fallback)
function parseCSVText(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  return lines.map(line => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if ((ch === ',' || ch === '\t') && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  });
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_\-]/g, '');
}

function parseImportFile(text: string, existingAudience: AudienceMember[]): ImportRow[] {
  const rows = parseCSVText(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map(normalizeHeader);

  const col = (row: string[], key: string): string => {
    const idx = headers.indexOf(key);
    return idx >= 0 ? (row[idx] || '').trim() : '';
  };

  const existingEmails = new Set(existingAudience.map(m => m.email.toLowerCase()));

  return rows.slice(1).map(row => {
    const name = col(row, 'name') || col(row, 'fullname');
    const email = col(row, 'email');
    const phone = col(row, 'phone') || col(row, 'phonenumber');
    const brand = col(row, 'brand');
    const source = col(row, 'source');
    const tags = col(row, 'tags');
    const subscriptionStatus = col(row, 'subscriptionstatus') || col(row, 'status');
    const consentGiven = col(row, 'consentgiven') || col(row, 'consent');
    const consentDate = col(row, 'consentdate');

    let _valid = true;
    let _error = '';
    if (!name) { _valid = false; _error = 'Missing name'; }
    else if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { _valid = false; _error = 'Invalid email'; }

    const _action: 'create' | 'update' = existingEmails.has(email.toLowerCase()) ? 'update' : 'create';

    return { name, email, phone, brand, source, tags, subscriptionStatus, consentGiven, consentDate, _valid, _error, _action };
  });
}

export default function AudiencePage() {
  const [audience, setAudience] = useState<AudienceMember[]>(initialAudience);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterTag, setFilterTag] = useState('All');
  const [brandView, setBrandView] = useState<BrandView>('1Tech Academy');
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<AudienceMember | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AudienceMember | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '', email: '', phone: '', brand: '1Tech Academy' as BrandView,
    source: 'Website', tags: [] as string[], subscriptionStatus: 'Subscribed' as SubscriptionStatus,
    consentGiven: false, consentDate: '',
  });

  // Import state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importDragOver, setImportDragOver] = useState(false);
  const [importStep, setImportStep] = useState<'upload' | 'preview' | 'done'>('upload');
  const [importResult, setImportResult] = useState<{ created: number; updated: number; skipped: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = audience.filter(m => {
    const matchSearch = m.name.toLowerCase().includes(search.toLowerCase()) || m.email.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || m.subscriptionStatus === filterStatus;
    const matchBrand = m.brand === brandView;
    const matchTag = filterTag === 'All' || m.tags.includes(filterTag);
    return matchSearch && matchStatus && matchBrand && matchTag;
  });

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3500);
  }

  function openCreate() {
    setEditTarget(null);
    setForm({ name: '', email: '', phone: '', brand: brandView, source: 'Website', tags: [], subscriptionStatus: 'Subscribed', consentGiven: false, consentDate: '' });
    setShowModal(true);
  }

  function openEdit(m: AudienceMember) {
    setEditTarget(m);
    setForm({ name: m.name, email: m.email, phone: m.phone, brand: m.brand, source: m.source, tags: [...m.tags], subscriptionStatus: m.subscriptionStatus, consentGiven: m.consentGiven, consentDate: m.consentDate });
    setShowModal(true);
  }

  function toggleTag(tag: string) {
    setForm(f => ({ ...f, tags: f.tags.includes(tag) ? f.tags.filter(t => t !== tag) : [...f.tags, tag] }));
  }

  function toggleAllTags() {
    setForm(f => ({ ...f, tags: f.tags.length === TAG_OPTIONS.length ? [] : [...TAG_OPTIONS] }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    setSaving(true);
    try {
      if (editTarget) {
        setAudience(prev => prev.map(m => m.id === editTarget.id ? { ...m, ...form } : m));
        addToast(`"${form.name}" updated`);
      } else {
        const newMember: AudienceMember = {
          id: `AUD${Date.now()}`,
          name: form.name,
          email: form.email,
          phone: form.phone,
          brand: form.brand,
          source: form.source,
          tags: form.tags,
          subscriptionStatus: form.subscriptionStatus,
          consentGiven: form.consentGiven,
          consentDate: form.consentDate,
          createdAt: new Date().toISOString().split('T')[0],
        };
        setAudience(prev => [newMember, ...prev]);
        addToast(`"${form.name}" added to audience`);
        crmStore.addActivity({ type: 'contact', message: `New audience member "${form.name}" added for ${form.brand}`, actor: crmStore.currentUser.name, time: 'just now', icon: 'UserPlusIcon', color: 'text-purple-500', bg: 'bg-purple-50' });
      }
    } finally {
      setSaving(false);
      setShowModal(false);
    }
  }

  function handleDelete() {
    if (!deleteTarget) return;
    setAudience(prev => prev.filter(m => m.id !== deleteTarget.id));
    addToast(`"${deleteTarget.name}" removed`, 'info');
    setDeleteTarget(null);
  }

  function handleExport() {
    const rows = filtered.map(m => ({
      Name: m.name, Email: m.email, Phone: m.phone, Brand: m.brand,
      Source: m.source, Tags: m.tags.join(', '),
      'Subscription Status': m.subscriptionStatus,
      'Consent Given': m.consentGiven ? 'Yes' : 'No',
      'Consent Date': m.consentDate || '—',
      'Added Date': m.createdAt,
    }));
    exportToCSV(rows, `audience_${brandView.replace(' ', '_')}`);
    addToast('Audience exported');
  }

  // ── Import handlers ──────────────────────────────────────────────────────────
  function openImportModal() {
    setImportRows([]);
    setImportFileName('');
    setImportStep('upload');
    setImportResult(null);
    setShowImportModal(true);
  }

  function processFileText(text: string, fileName: string) {
    setImportFileName(fileName);
    const rows = parseImportFile(text, audience);
    setImportRows(rows);
    setImportStep('preview');
  }

  function handleFileSelect(file: File) {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'xlsx', 'xls'].includes(ext || '')) {
      addToast('Please upload a .csv, .xlsx, or .xls file', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      processFileText(text, file.name);
    };
    reader.readAsText(file);
  }

  function handleFileDrop(e: React.DragEvent) {
    e.preventDefault();
    setImportDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  }

  function handleImportConfirm() {
    const validRows = importRows.filter(r => r._valid);
    let created = 0;
    let updated = 0;

    setAudience(prev => {
      let next = [...prev];
      for (const row of validRows) {
        const existingIdx = next.findIndex(m => m.email.toLowerCase() === row.email.toLowerCase());
        const resolvedBrand: BrandView = BRANDS.includes(row.brand as BrandView) ? (row.brand as BrandView) : brandView;
        const resolvedStatus: SubscriptionStatus = SUBSCRIPTION_STATUSES.includes(row.subscriptionStatus as SubscriptionStatus) ? (row.subscriptionStatus as SubscriptionStatus) : 'Subscribed';
        const resolvedTags = row.tags ? row.tags.split(/[,;]/).map(t => t.trim()).filter(Boolean) : [];
        const consentGiven = ['yes', 'true', '1'].includes((row.consentGiven || '').toLowerCase());

        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            name: row.name || next[existingIdx].name,
            phone: row.phone || next[existingIdx].phone,
            brand: resolvedBrand,
            source: row.source || next[existingIdx].source,
            tags: resolvedTags.length > 0 ? resolvedTags : next[existingIdx].tags,
            subscriptionStatus: resolvedStatus,
            consentGiven,
            consentDate: row.consentDate || next[existingIdx].consentDate,
          };
          updated++;
        } else {
          next = [{
            id: `AUD${Date.now()}_${created}`,
            name: row.name,
            email: row.email,
            phone: row.phone || '',
            brand: resolvedBrand,
            source: row.source || 'Import',
            tags: resolvedTags,
            subscriptionStatus: resolvedStatus,
            consentGiven,
            consentDate: row.consentDate || '',
            createdAt: new Date().toISOString().split('T')[0],
          }, ...next];
          created++;
        }
      }
      return next;
    });

    const skipped = importRows.filter(r => !r._valid).length;
    setImportResult({ created, updated, skipped });
    setImportStep('done');

    crmStore.addActivity({
      type: 'contact',
      message: `Audience import: ${created} created, ${updated} updated via Excel/CSV upload`,
      actor: crmStore.currentUser.name,
      time: 'just now',
      icon: 'ArrowUpTrayIcon',
      color: 'text-green-600',
      bg: 'bg-green-50',
    });
  }

  function downloadTemplate() {
    const template = [{ Name: 'John Doe', Email: 'john@example.com', Phone: '+234 800 000 0000', Brand: '1Tech Academy', Source: 'Import', Tags: 'Newsletter,VIP', 'Subscription Status': 'Subscribed', 'Consent Given': 'Yes', 'Consent Date': '2026-01-01' }];
    exportToCSV(template, 'audience_import_template');
    addToast('Template downloaded');
  }

  const allTagsInBrand = Array.from(new Set(audience.filter(m => m.brand === brandView).flatMap(m => m.tags)));
  const validImportRows = importRows.filter(r => r._valid);
  const invalidImportRows = importRows.filter(r => !r._valid);

  return (
    <AppLayout currentPath="/audience">
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand Dropdown */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Brand:</span>
          <select
            value={brandView}
            onChange={e => setBrandView(e.target.value as BrandView)}
            className="text-sm border border-border rounded-lg px-3 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Audience</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Digital Marketing audience management · {brandView}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export CSV
            </button>
            <button onClick={openImportModal} className="btn-secondary text-xs gap-1.5 border-green-300 text-green-700 hover:bg-green-50">
              <Icon name="ArrowUpTrayIcon" size={15} />
              Import Excel / CSV
            </button>
            <button onClick={openCreate} className="btn-primary text-xs gap-1.5">
              <Icon name="UserPlusIcon" size={15} />
              Add Member
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Audience', value: filtered.length.toString(), icon: 'UsersIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Subscribed', value: filtered.filter(m => m.subscriptionStatus === 'Subscribed').length.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Pending', value: filtered.filter(m => m.subscriptionStatus === 'Pending').length.toString(), icon: 'ClockIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Consent Given', value: filtered.filter(m => m.consentGiven).length.toString(), icon: 'ShieldCheckIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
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

        {/* Table */}
        <div className="card border border-border">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-foreground">Audience Members — {brandView}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                {SUBSCRIPTION_STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={filterTag} onChange={e => setFilterTag(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Tags</option>
                {allTagsInBrand.map(t => <option key={t}>{t}</option>)}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search audience..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Name</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Email</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Phone</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Brand</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Source</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tags</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Consent</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">No audience members found for {brandView}</td></tr>
                ) : filtered.map(m => (
                  <tr key={m.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                          {m.name.charAt(0)}
                        </div>
                        <span className="font-medium text-foreground">{m.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{m.email}</td>
                    <td className="px-4 py-3 text-muted-foreground">{m.phone}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.brand === '1Tech Academy' ? 'bg-yellow-100 text-yellow-700' : 'bg-purple-100 text-purple-700'}`}>{m.brand}</span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{m.source}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {m.tags.slice(0, 2).map(tag => (
                          <span key={tag} className="px-1.5 py-0.5 rounded text-xs bg-blue-50 text-blue-700">{tag}</span>
                        ))}
                        {m.tags.length > 2 && <span className="text-xs text-muted-foreground">+{m.tags.length - 2}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[m.subscriptionStatus]}`}>{m.subscriptionStatus}</span>
                    </td>
                    <td className="px-4 py-3">
                      {m.consentGiven ? (
                        <div>
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">Yes</span>
                          {m.consentDate && <p className="text-xs text-muted-foreground mt-0.5">{m.consentDate}</p>}
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(m)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                          <Icon name="PencilIcon" size={14} />
                        </button>
                        <button onClick={() => setDeleteTarget(m)} className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                          <Icon name="TrashIcon" size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── Import Modal ─────────────────────────────────────────────────────── */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-border flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-green-100 flex items-center justify-center">
                  <Icon name="ArrowUpTrayIcon" size={18} className="text-green-700" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">Import Audience</h2>
                  <p className="text-xs text-muted-foreground">Upload an Excel or CSV file to create or update contacts</p>
                </div>
              </div>
              <button onClick={() => setShowImportModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {/* Step: Upload */}
              {importStep === 'upload' && (
                <div className="space-y-4">
                  {/* Template download */}
                  <div className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="flex items-center gap-2">
                      <Icon name="DocumentTextIcon" size={16} className="text-blue-600" />
                      <span className="text-sm text-blue-700 font-medium">Need a template?</span>
                      <span className="text-xs text-blue-600">Download the sample CSV to see the expected format.</span>
                    </div>
                    <button onClick={downloadTemplate} className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1">
                      <Icon name="ArrowDownTrayIcon" size={13} />
                      Download
                    </button>
                  </div>

                  {/* Drag & drop zone */}
                  <div
                    onDragOver={e => { e.preventDefault(); setImportDragOver(true); }}
                    onDragLeave={() => setImportDragOver(false)}
                    onDrop={handleFileDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${importDragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/30'}`}
                  >
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
                        <Icon name="CloudArrowUpIcon" size={28} className="text-muted-foreground" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">Drag & drop your file here</p>
                        <p className="text-xs text-muted-foreground mt-1">or click to browse — supports .csv, .xlsx, .xls</p>
                      </div>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="hidden"
                      onChange={e => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }}
                    />
                  </div>

                  {/* Column guide */}
                  <div className="p-3 bg-muted/40 rounded-lg">
                    <p className="text-xs font-semibold text-muted-foreground mb-2">Expected columns (case-insensitive):</p>
                    <div className="flex flex-wrap gap-1.5">
                      {['Name *', 'Email *', 'Phone', 'Brand', 'Source', 'Tags', 'Subscription Status', 'Consent Given', 'Consent Date'].map(col => (
                        <span key={col} className={`px-2 py-0.5 rounded text-xs font-medium ${col.includes('*') ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{col}</span>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">* Required. Tags should be comma-separated. Existing emails will be updated; new emails will be created.</p>
                  </div>
                </div>
              )}

              {/* Step: Preview */}
              {importStep === 'preview' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{importFileName}</p>
                      <p className="text-xs text-muted-foreground">{importRows.length} rows detected · <span className="text-green-600">{validImportRows.length} valid</span> · <span className="text-red-600">{invalidImportRows.length} invalid</span></p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{validImportRows.filter(r => r._action === 'create').length} to create · {validImportRows.filter(r => r._action === 'update').length} to update</span>
                    </div>
                  </div>

                  {/* Preview table */}
                  <div className="border border-border rounded-lg overflow-hidden">
                    <div className="overflow-x-auto max-h-64">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/60 sticky top-0">
                          <tr>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Status</th>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Name</th>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Email</th>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Phone</th>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Brand</th>
                            <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {importRows.map((row, i) => (
                            <tr key={i} className={row._valid ? 'hover:bg-muted/20' : 'bg-red-50/50'}>
                              <td className="px-3 py-2">
                                {row._valid ? (
                                  <span className="w-4 h-4 rounded-full bg-green-500 flex items-center justify-center inline-flex">
                                    <Icon name="CheckIcon" size={10} className="text-white" />
                                  </span>
                                ) : (
                                  <span title={row._error} className="w-4 h-4 rounded-full bg-red-500 flex items-center justify-center inline-flex cursor-help">
                                    <Icon name="XMarkIcon" size={10} className="text-white" />
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-foreground">{row.name || <span className="text-red-500 italic">missing</span>}</td>
                              <td className="px-3 py-2 text-muted-foreground">{row.email || <span className="text-red-500 italic">missing</span>}</td>
                              <td className="px-3 py-2 text-muted-foreground">{row.phone || '—'}</td>
                              <td className="px-3 py-2 text-muted-foreground">{row.brand || brandView}</td>
                              <td className="px-3 py-2">
                                {row._valid && (
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${row._action === 'create' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                                    {row._action === 'create' ? 'Create' : 'Update'}
                                  </span>
                                )}
                                {!row._valid && <span className="text-red-600 text-xs">{row._error}</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {validImportRows.length === 0 && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                      No valid rows found. Please check your file format and try again.
                    </div>
                  )}
                </div>
              )}

              {/* Step: Done */}
              {importStep === 'done' && importResult && (
                <div className="flex flex-col items-center gap-5 py-6">
                  <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                    <Icon name="CheckCircleIcon" size={36} className="text-green-600" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-lg font-bold text-foreground">Import Complete</h3>
                    <p className="text-sm text-muted-foreground mt-1">Your audience has been updated successfully.</p>
                  </div>
                  <div className="grid grid-cols-3 gap-4 w-full max-w-sm">
                    <div className="text-center p-3 bg-green-50 border border-green-200 rounded-lg">
                      <p className="text-2xl font-bold text-green-700">{importResult.created}</p>
                      <p className="text-xs text-green-600 mt-0.5">Created</p>
                    </div>
                    <div className="text-center p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <p className="text-2xl font-bold text-blue-700">{importResult.updated}</p>
                      <p className="text-xs text-blue-600 mt-0.5">Updated</p>
                    </div>
                    <div className="text-center p-3 bg-gray-50 border border-gray-200 rounded-lg">
                      <p className="text-2xl font-bold text-gray-600">{importResult.skipped}</p>
                      <p className="text-xs text-gray-500 mt-0.5">Skipped</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="p-5 border-t border-border flex-shrink-0 flex items-center justify-between gap-3">
              {importStep === 'upload' && (
                <button onClick={() => setShowImportModal(false)} className="btn-secondary text-sm">Cancel</button>
              )}
              {importStep === 'preview' && (
                <>
                  <button onClick={() => setImportStep('upload')} className="btn-secondary text-sm flex items-center gap-1.5">
                    <Icon name="ArrowLeftIcon" size={14} />
                    Back
                  </button>
                  <button
                    onClick={handleImportConfirm}
                    disabled={validImportRows.length === 0}
                    className="btn-primary text-sm disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Icon name="ArrowUpTrayIcon" size={14} />
                    Import {validImportRows.length} Contact{validImportRows.length !== 1 ? 's' : ''}
                  </button>
                </>
              )}
              {importStep === 'done' && (
                <button onClick={() => setShowImportModal(false)} className="btn-primary text-sm ml-auto">Done</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit Audience Member' : 'Add Audience Member'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                <select value={form.brand} onChange={e => setForm(f => ({ ...f, brand: e.target.value as BrandView }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  {BRANDS.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Full Name *</label>
                  <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Phone</label>
                  <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Email *</label>
                <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Source</label>
                  <select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {SOURCES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Subscription Status</label>
                  <select value={form.subscriptionStatus} onChange={e => setForm(f => ({ ...f, subscriptionStatus: e.target.value as SubscriptionStatus }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {SUBSCRIPTION_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Tags</label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.tags.length === TAG_OPTIONS.length}
                      onChange={toggleAllTags}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span className="text-xs text-muted-foreground">Select All</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 p-2 border border-border rounded-lg bg-muted/10">
                  {TAG_OPTIONS.map(tag => (
                    <label key={tag} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.tags.includes(tag)}
                        onChange={() => toggleTag(tag)}
                        className="rounded border-border text-primary focus:ring-primary"
                      />
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${form.tags.includes(tag) ? 'bg-primary text-white border-primary' : 'border-border text-muted-foreground'}`}>
                        {tag}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.consentGiven} onChange={e => setForm(f => ({ ...f, consentGiven: e.target.checked }))}
                    className="rounded border-border text-primary focus:ring-primary" />
                  <span className="text-sm text-foreground">Consent Given</span>
                </label>
                {form.consentGiven && (
                  <input type="date" value={form.consentDate} onChange={e => setForm(f => ({ ...f, consentDate: e.target.value }))}
                    className="flex-1 px-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                )}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary text-sm">
                  {saving ? 'Saving...' : editTarget ? 'Update' : 'Add Member'}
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
            <h2 className="text-lg font-bold text-foreground mb-2">Remove from Audience</h2>
            <p className="text-sm text-muted-foreground mb-5">Remove <strong>{deleteTarget.name}</strong> from the audience?</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleDelete} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">Remove</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
