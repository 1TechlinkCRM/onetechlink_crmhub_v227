'use client';
import React, { useState, useRef, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

type PageStatus = 'Published' | 'Draft' | 'Scheduled';
type PageType = 'Home' | 'About' | 'Course' | 'Blog' | 'Contact' | 'FAQ' | 'Pricing' | 'Custom';

interface WebsitePage {
  id: string;
  title: string;
  slug: string;
  type: PageType;
  status: PageStatus;
  views: number;
  bounceRate: string;
  avgTime: string;
  brand: string;
  lastModified: string;
  author: string;
}

const statusColors: Record<PageStatus, string> = {
  Published: 'bg-green-100 text-green-700',
  Draft: 'bg-amber-100 text-amber-700',
  Scheduled: 'bg-blue-100 text-blue-700',
};

const typeColors: Record<PageType, string> = {
  Home: 'bg-purple-100 text-purple-700',
  About: 'bg-teal-100 text-teal-700',
  Course: 'bg-blue-100 text-blue-700',
  Blog: 'bg-orange-100 text-orange-700',
  Contact: 'bg-green-100 text-green-700',
  FAQ: 'bg-indigo-100 text-indigo-700',
  Pricing: 'bg-pink-100 text-pink-700',
  Custom: 'bg-gray-100 text-gray-700',
};

const typeIconMap: Record<PageType, string> = {
  Home: 'HomeIcon',
  About: 'InformationCircleIcon',
  Course: 'AcademicCapIcon',
  Blog: 'NewspaperIcon',
  Contact: 'EnvelopeIcon',
  FAQ: 'QuestionMarkCircleIcon',
  Pricing: 'CurrencyDollarIcon',
  Custom: 'DocumentTextIcon',
};

const mockPages: WebsitePage[] = [];

const PAGE_TYPES: PageType[] = ['Home', 'About', 'Course', 'Blog', 'Contact', 'FAQ', 'Pricing', 'Custom'];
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

export default function WebsitePage() {
  const role = crmStore.currentUser.role;
  const [pages, setPages] = useState<WebsitePage[]>(mockPages);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType, setFilterType] = useState('All');
  const [brandView, setBrandView] = useState('1Tech Academy');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<WebsitePage | null>(null);
  const [form, setForm] = useState({ title: '', slug: '', type: 'Custom' as PageType, status: 'Draft' as PageStatus, brand: '1Tech Academy', author: '' });

  const canEdit = ['CRM Admin', 'Digital Marketing', 'Marketing'].includes(role);

  function handleAddBrand(b: string) {
    if (!brands.includes(b)) setBrands(prev => [...prev, b]);
  }

  const filtered = pages.filter((p) => {
    const matchBrand = p.brand === brandView;
    const matchSearch = p.title.toLowerCase().includes(search.toLowerCase()) || p.slug.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || p.status === filterStatus;
    const matchType = filterType === 'All' || p.type === filterType;
    return matchBrand && matchSearch && matchStatus && matchType;
  });

  const stats = {
    total: filtered.length,
    published: filtered.filter((p) => p.status === 'Published').length,
    totalViews: filtered.reduce((a, p) => a + p.views, 0),
    drafts: filtered.filter((p) => p.status === 'Draft').length,
  };

  function openCreate() {
    setEditTarget(null);
    setForm({ title: '', slug: '', type: 'Custom', status: 'Draft', brand: brandView, author: crmStore.currentUser.name });
    setShowModal(true);
  }

  function openEdit(p: WebsitePage) {
    setEditTarget(p);
    setForm({ title: p.title, slug: p.slug, type: p.type, status: p.status, brand: p.brand, author: p.author });
    setShowModal(true);
  }

  function handleSave() {
    if (!form.title.trim()) return;
    if (editTarget) {
      setPages((prev) => prev.map((p) => p.id === editTarget.id ? { ...p, ...form, lastModified: new Date().toISOString().slice(0, 10) } : p));
    } else {
      const newPage: WebsitePage = {
        id: `WP${Date.now()}`,
        title: form.title,
        slug: form.slug || `/${form.title.toLowerCase().replace(/\s+/g, '-')}`,
        type: form.type,
        status: form.status,
        views: 0,
        bounceRate: '—',
        avgTime: '—',
        brand: form.brand,
        lastModified: new Date().toISOString().slice(0, 10),
        author: form.author || crmStore.currentUser.name,
      };
      setPages((prev) => [newPage, ...prev]);
    }
    setShowModal(false);
  }

  function handleDelete(id: string) {
    setPages((prev) => prev.filter((p) => p.id !== id));
  }

  function handlePublish(id: string) {
    setPages(prev => prev.map(p => p.id === id ? { ...p, status: 'Published' as PageStatus, lastModified: new Date().toISOString().slice(0, 10) } : p));
  }

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Website</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage website pages, content, and performance</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <BrandDropdown brands={brands} value={brandView} onChange={setBrandView} onAddBrand={handleAddBrand} />
            {canEdit && (
              <button onClick={openCreate} className="btn-primary flex items-center gap-2 text-sm">
                <Icon name="PlusIcon" size={16} />
                Add Page
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Pages', value: stats.total, icon: 'DocumentDuplicateIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Published', value: stats.published, icon: 'GlobeAltIcon', color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Total Views', value: stats.totalViews.toLocaleString(), icon: 'EyeIcon', color: 'text-purple-600', bg: 'bg-purple-50' },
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

        {/* Filters + View Toggle */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <div className="relative flex-1">
            <Icon name="MagnifyingGlassIcon" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input type="text" placeholder="Search pages..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9 w-full text-sm" />
          </div>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="input text-sm w-full sm:w-36">
            <option value="All">All Types</option>
            {PAGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input text-sm w-full sm:w-36">
            <option value="All">All Statuses</option>
            <option value="Published">Published</option>
            <option value="Draft">Draft</option>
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
                <Icon name="GlobeAltIcon" size={40} className="mx-auto mb-3 opacity-30" />
                <p className="font-medium">No pages found</p>
                <p className="text-sm mt-1">Add your first page for {brandView}</p>
              </div>
            ) : filtered.map((p) => (
              <div key={p.id} className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-md transition-shadow group">
                {/* Page Preview */}
                <div className="h-32 bg-gradient-to-br from-slate-100 to-slate-200 relative flex items-center justify-center">
                  <div className="text-center">
                    <Icon name={typeIconMap[p.type] as Parameters<typeof Icon>[0]['name']} size={28} className="mx-auto text-slate-400 mb-1" />
                    <p className="text-xs text-slate-500 font-medium">{p.slug}</p>
                  </div>
                  <div className="absolute top-3 left-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[p.type]}`}>{p.type}</span>
                  </div>
                  <div className="absolute top-3 right-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[p.status]}`}>{p.status}</span>
                  </div>
                  {canEdit && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button onClick={() => openEdit(p)} className="px-3 py-1.5 bg-white text-gray-800 text-xs font-medium rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1">
                        <Icon name="PencilSquareIcon" size={13} />
                        Edit
                      </button>
                      {p.status === 'Draft' && (
                        <button onClick={() => handlePublish(p.id)} className="px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded-lg hover:bg-green-700 transition-colors flex items-center gap-1">
                          <Icon name="GlobeAltIcon" size={13} />
                          Publish
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <h3 className="font-semibold text-foreground text-sm">{p.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">by {p.author}</p>
                    </div>
                    {canEdit && (
                      <button onClick={() => handleDelete(p.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors flex-shrink-0">
                        <Icon name="TrashIcon" size={14} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground border-t border-border pt-3 mt-2">
                    <div className="flex items-center gap-1">
                      <Icon name="EyeIcon" size={12} />
                      <span>{p.views.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Icon name="ArrowUturnLeftIcon" size={12} />
                      <span>{p.bounceRate}</span>
                    </div>
                    <div className="ml-auto">{p.lastModified}</div>
                  </div>
                </div>
              </div>
            ))}
            {canEdit && (
              <button onClick={openCreate} className="border-2 border-dashed border-border rounded-xl h-[220px] flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors group">
                <div className="w-10 h-10 rounded-full bg-muted group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                  <Icon name="PlusIcon" size={20} />
                </div>
                <span className="text-sm font-medium">Add New Page</span>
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
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Page Title</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Type</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Views</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Bounce Rate</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Avg. Time</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Modified</th>
                    {canEdit && <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.length === 0 ? (
                    <tr><td colSpan={canEdit ? 8 : 7} className="text-center py-12 text-muted-foreground">No pages found</td></tr>
                  ) : filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <Icon name={typeIconMap[p.type] as Parameters<typeof Icon>[0]['name']} size={16} className="text-primary" />
                          </div>
                          <div>
                            <p className="font-medium text-foreground">{p.title}</p>
                            <p className="text-xs text-muted-foreground">{p.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[p.type]}`}>{p.type}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[p.status]}`}>{p.status}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">{p.views.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-foreground">{p.bounceRate}</td>
                      <td className="px-4 py-3 text-right text-foreground">{p.avgTime}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.lastModified}</td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => openEdit(p)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                              <Icon name="PencilSquareIcon" size={15} />
                            </button>
                            <button onClick={() => handleDelete(p.id)} className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors">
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
              <h2 className="font-semibold text-foreground">{editTarget ? 'Edit Page' : 'Add New Page'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Page Title *</label>
                <input type="text" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} className="input w-full text-sm" placeholder="e.g. About Us" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">URL Slug</label>
                <input type="text" value={form.slug} onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))} className="input w-full text-sm" placeholder="/about" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Page Type</label>
                  <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as PageType }))} className="input w-full text-sm">
                    {PAGE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as PageStatus }))} className="input w-full text-sm">
                    <option value="Draft">Draft</option>
                    <option value="Published">Published</option>
                    <option value="Scheduled">Scheduled</option>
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
                  <label className="block text-sm font-medium text-foreground mb-1">Author</label>
                  <input type="text" value={form.author} onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))} className="input w-full text-sm" placeholder="Author name" />
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-border">
              <button onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleSave} className="flex-1 btn-primary text-sm">{editTarget ? 'Save Changes' : 'Add Page'}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
