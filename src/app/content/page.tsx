'use client';
import React, { useState, useRef, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import RichTextEditor from '@/components/RichTextEditor';
import { crmStore } from '@/lib/crmStore';

type ContentStatus = 'Published' | 'Draft' | 'In Review' | 'Scheduled';
type ContentType = 'Blog Post' | 'Email' | 'Social Post' | 'Video Script' | 'Ad Copy' | 'Newsletter';

interface ContentItem {
  id: string;
  title: string;
  type: ContentType;
  status: ContentStatus;
  author: string;
  brand: string;
  tags: string[];
  views: number;
  engagement: string;
  createdAt: string;
  publishedAt: string;
  excerpt: string;
}

const statusColors: Record<ContentStatus, string> = {
  Published: 'bg-green-100 text-green-700',
  Draft: 'bg-amber-100 text-amber-700',
  'In Review': 'bg-blue-100 text-blue-700',
  Scheduled: 'bg-purple-100 text-purple-700',
};

const typeColors: Record<ContentType, string> = {
  'Blog Post': 'bg-blue-100 text-blue-700',
  'Email': 'bg-indigo-100 text-indigo-700',
  'Social Post': 'bg-pink-100 text-pink-700',
  'Video Script': 'bg-red-100 text-red-700',
  'Ad Copy': 'bg-orange-100 text-orange-700',
  'Newsletter': 'bg-teal-100 text-teal-700',
};

const typeIconMap: Record<ContentType, string> = {
  'Blog Post': 'NewspaperIcon',
  'Email': 'EnvelopeIcon',
  'Social Post': 'ChatBubbleLeftRightIcon',
  'Video Script': 'VideoCameraIcon',
  'Ad Copy': 'MegaphoneIcon',
  'Newsletter': 'DocumentTextIcon',
};

const typeBgMap: Record<ContentType, string> = {
  'Blog Post': 'from-blue-50 to-blue-100',
  'Email': 'from-indigo-50 to-indigo-100',
  'Social Post': 'from-pink-50 to-pink-100',
  'Video Script': 'from-red-50 to-red-100',
  'Ad Copy': 'from-orange-50 to-orange-100',
  'Newsletter': 'from-teal-50 to-teal-100',
};

const mockContent: ContentItem[] = [];

const CONTENT_TYPES: ContentType[] = ['Blog Post', 'Email', 'Social Post', 'Video Script', 'Ad Copy', 'Newsletter'];
const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];

function BrandDropdown({ brands, value, onChange, onAddBrand }: { brands: string[]; value: string; onChange: (b: string) => void; onAddBrand: (b: string) => void }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newBrand, setNewBrand] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleAdd() {
    if (newBrand.trim()) {
      onAddBrand(newBrand.trim());
      onChange(newBrand.trim());
      setNewBrand('');
      setAdding(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-card border border-border rounded-lg hover:bg-muted transition-colors min-w-[160px] justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-primary" />
          <span>{value}</span>
        </div>
        <Icon name="ChevronDownIcon" size={14} className="text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-52 bg-card border border-border rounded-xl shadow-lg z-30 overflow-hidden">
          <div className="p-1">
            {brands.map(b => (
              <button key={b} onClick={() => { onChange(b); setOpen(false); }} className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors ${value === b ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted text-foreground'}`}>
                <div className={`w-2 h-2 rounded-full ${value === b ? 'bg-primary' : 'bg-muted-foreground'}`} />
                {b}
                {value === b && <Icon name="CheckIcon" size={14} className="ml-auto text-primary" />}
              </button>
            ))}
          </div>
          <div className="border-t border-border p-1">
            {adding ? (
              <div className="px-2 py-1.5 flex gap-1.5">
                <input autoFocus value={newBrand} onChange={e => setNewBrand(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleAdd(); if (e.key === 'Escape') setAdding(false); }} placeholder="Brand name..." className="flex-1 text-xs px-2 py-1 border border-border rounded bg-background focus:outline-none focus:ring-1 focus:ring-primary" />
                <button onClick={handleAdd} className="text-xs px-2 py-1 bg-primary text-white rounded hover:bg-primary/90">Add</button>
              </div>
            ) : (
              <button onClick={() => setAdding(true)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-primary hover:bg-primary/5 rounded-lg transition-colors">
                <Icon name="PlusIcon" size={14} />
                Add Brand
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ContentPage() {
  const role = crmStore.currentUser.role;
  const [content, setContent] = useState<ContentItem[]>(mockContent);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [brandView, setBrandView] = useState('1Tech Academy');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<ContentItem | null>(null);
  const [form, setForm] = useState({ title: '', type: 'Blog Post' as ContentType, status: 'Draft' as ContentStatus, brand: '1Tech Academy', tags: '', excerpt: '' });

  const canEdit = ['CRM Admin', 'Digital Marketing', 'Marketing'].includes(role);

  function handleAddBrand(b: string) {
    if (!brands.includes(b)) setBrands(prev => [...prev, b]);
  }

  const filtered = content.filter((c) => {
    const matchBrand = c.brand === brandView;
    const matchSearch = c.title.toLowerCase().includes(search.toLowerCase()) || c.author.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || c.status === filterStatus;
    const matchType = filterType === 'All' || c.type === filterType;
    return matchBrand && matchSearch && matchStatus && matchType;
  });

  const stats = {
    total: filtered.length,
    published: filtered.filter((c) => c.status === 'Published').length,
    totalViews: filtered.reduce((a, c) => a + c.views, 0),
    inReview: filtered.filter((c) => c.status === 'In Review').length,
  };

  function openCreate() {
    setEditTarget(null);
    setForm({ title: '', type: 'Blog Post', status: 'Draft', brand: brandView, tags: '', excerpt: '' });
    setShowModal(true);
  }

  function openEdit(c: ContentItem) {
    setEditTarget(c);
    setForm({ title: c.title, type: c.type, status: c.status, brand: c.brand, tags: c.tags.join(', '), excerpt: c.excerpt });
    setShowModal(true);
  }

  function handleSave() {
    if (!form.title.trim()) return;
    if (editTarget) {
      setContent((prev) => prev.map((c) => c.id === editTarget.id ? { ...c, ...form, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) } : c));
    } else {
      const newItem: ContentItem = {
        id: `CNT${Date.now()}`,
        title: form.title,
        type: form.type,
        status: form.status,
        author: crmStore.currentUser.name,
        brand: form.brand,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        views: 0,
        engagement: '—',
        createdAt: new Date().toISOString().slice(0, 10),
        publishedAt: form.status === 'Published' ? new Date().toISOString().slice(0, 10) : '',
        excerpt: form.excerpt,
      };
      setContent((prev) => [newItem, ...prev]);
    }
    setShowModal(false);
  }

  function handleDelete(id: string) {
    setContent((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Content</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage all marketing content across channels</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <BrandDropdown brands={brands} value={brandView} onChange={setBrandView} onAddBrand={handleAddBrand} />
            {canEdit && (
              <button onClick={openCreate} className="btn-primary flex items-center gap-2 text-sm">
                <Icon name="PlusIcon" size={16} />
                Create Content
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Content', value: stats.total, icon: 'DocumentTextIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Published', value: stats.published, icon: 'CheckCircleIcon', color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Total Views', value: stats.totalViews.toLocaleString(), icon: 'EyeIcon', color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'In Review', value: stats.inReview, icon: 'ClipboardDocumentCheckIcon', color: 'text-amber-600', bg: 'bg-amber-50' },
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

        {/* Filters + View Toggle */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <div className="relative flex-1">
            <Icon name="MagnifyingGlassIcon" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="Search content or author..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9 w-full text-sm" />
          </div>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="input text-sm w-full sm:w-40">
            <option value="All">All Types</option>
            {CONTENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input text-sm w-full sm:w-36">
            <option value="All">All Statuses</option>
            <option value="Published">Published</option>
            <option value="Draft">Draft</option>
            <option value="In Review">In Review</option>
            <option value="Scheduled">Scheduled</option>
          </select>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded transition-colors ${viewMode === 'grid' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              <Icon name="Squares2X2Icon" size={16} />
            </button>
            <button onClick={() => setViewMode('list')} className={`p-1.5 rounded transition-colors ${viewMode === 'list' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              <Icon name="ListBulletIcon" size={16} />
            </button>
          </div>
        </div>

        {/* Grid View */}
        {viewMode === 'grid' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.length === 0 ? (
              <div className="col-span-3 text-center py-16 text-muted-foreground">
                <Icon name="DocumentTextIcon" size={40} className="mx-auto mb-3 opacity-30" />
                <p className="font-medium">No content found</p>
                <p className="text-sm mt-1">Create your first content piece for {brandView}</p>
              </div>
            ) : filtered.map((c) => (
              <div key={c.id} className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-md transition-shadow group flex flex-col">
                {/* Content Type Banner */}
                <div className={`h-24 bg-gradient-to-br ${typeBgMap[c.type]} relative flex items-center justify-center`}>
                  <Icon name={typeIconMap[c.type] as Parameters<typeof Icon>[0]['name']} size={32} className="text-gray-400 opacity-60" />
                  <div className="absolute top-3 left-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[c.type]}`}>{c.type}</span>
                  </div>
                  <div className="absolute top-3 right-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[c.status]}`}>{c.status}</span>
                  </div>
                  {canEdit && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button onClick={() => openEdit(c)} className="px-3 py-1.5 bg-white text-gray-800 text-xs font-medium rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1">
                        <Icon name="PencilSquareIcon" size={13} />
                        Edit
                      </button>
                    </div>
                  )}
                </div>
                {/* Card Body */}
                <div className="p-4 flex flex-col flex-1">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="font-semibold text-foreground text-sm leading-snug line-clamp-2 flex-1">{c.title}</h3>
                    {canEdit && (
                      <button onClick={() => handleDelete(c.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors flex-shrink-0">
                        <Icon name="TrashIcon" size={14} />
                      </button>
                    )}
                  </div>
                  {c.excerpt && <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{c.excerpt}</p>}
                  <div className="flex flex-wrap gap-1 mb-3">
                    {c.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{tag}</span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground border-t border-border pt-3 mt-auto">
                    <div className="flex items-center gap-1">
                      <Icon name="UserCircleIcon" size={12} />
                      <span className="truncate max-w-[80px]">{c.author}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Icon name="EyeIcon" size={12} />
                      <span>{c.views.toLocaleString()}</span>
                    </div>
                    <div className="ml-auto">{c.createdAt}</div>
                  </div>
                </div>
              </div>
            ))}
            {canEdit && (
              <button onClick={openCreate} className="border-2 border-dashed border-border rounded-xl h-[220px] flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors group">
                <div className="w-10 h-10 rounded-full bg-muted group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                  <Icon name="PlusIcon" size={20} />
                </div>
                <span className="text-sm font-medium">Create Content</span>
              </button>
            )}
          </div>
        )}

        {/* List View */}
        {viewMode === 'list' && (
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Title</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Type</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Author</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Views</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Engagement</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Created</th>
                    {canEdit && <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.length === 0 ? (
                    <tr><td colSpan={canEdit ? 8 : 7} className="text-center py-12 text-muted-foreground">No content found</td></tr>
                  ) : filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <Icon name={typeIconMap[c.type] as Parameters<typeof Icon>[0]['name']} size={16} className="text-primary" />
                          </div>
                          <div>
                            <p className="font-medium text-foreground line-clamp-1">{c.title}</p>
                            <div className="flex gap-1 mt-0.5 flex-wrap">
                              {c.tags.slice(0, 2).map((tag) => (
                                <span key={tag} className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{tag}</span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[c.type]}`}>{c.type}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[c.status]}`}>{c.status}</span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{c.author}</td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">{c.views.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-foreground">{c.engagement}</td>
                      <td className="px-4 py-3 text-muted-foreground">{c.createdAt}</td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => openEdit(c)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                              <Icon name="PencilSquareIcon" size={15} />
                            </button>
                            <button onClick={() => handleDelete(c.id)} className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors">
                              <Icon name="TrashIcon" size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-semibold text-foreground">{editTarget ? 'Edit Content' : 'Create Content'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Title *</label>
                <input type="text" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} className="input w-full text-sm" placeholder="Content title" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Excerpt / Description</label>
                <RichTextEditor
                  value={form.excerpt}
                  onChange={val => setForm(p => ({ ...p, excerpt: val }))}
                  placeholder="Brief description..."
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Content Type</label>
                  <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as ContentType }))} className="input w-full text-sm">
                    {CONTENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as ContentStatus }))} className="input w-full text-sm">
                    <option value="Draft">Draft</option>
                    <option value="In Review">In Review</option>
                    <option value="Scheduled">Scheduled</option>
                    <option value="Published">Published</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Brand</label>
                  <select value={form.brand} onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))} className="input w-full text-sm">
                    {brands.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Tags</label>
                  <input type="text" value={form.tags} onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))} className="input w-full text-sm" placeholder="Tag1, Tag2" />
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-border">
              <button onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleSave} className="flex-1 btn-primary text-sm">{editTarget ? 'Save Changes' : 'Create'}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
