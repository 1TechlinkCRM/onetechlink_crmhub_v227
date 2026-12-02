'use client';
import React, { useState, useRef, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import Link from 'next/link';
import CampaignDesigner from '@/components/builders/CampaignDesigner';
import {
  CampaignDesign, defaultDesign, loadLandingPages, upsertLandingPage, removeLandingPage,
  subscribeLandingPages, slugify, StoredLandingPage,
} from '@/lib/builderStore';

type PageStatus = 'Published' | 'Draft' | 'Archived';

interface LandingPage {
  id: string;
  name: string;
  url: string;
  status: PageStatus;
  visits: number;
  conversions: number;
  conversionRate: string;
  brand: string;
  campaign: string;
  createdAt: string;
  lastModified: string;
  template: string;
  thumbnail: string;
  source?: 'Direct' | 'Campaign';
  stored?: StoredLandingPage;
}

const statusColors: Record<PageStatus, string> = {
  Published: 'bg-green-100 text-green-700',
  Draft: 'bg-amber-100 text-amber-700',
  Archived: 'bg-gray-100 text-gray-500',
};

const TEMPLATES = [
  { id: 'blank', name: 'Blank Canvas', desc: 'Start from scratch', icon: 'DocumentIcon', color: 'bg-gray-50 border-gray-200' },
  { id: 'lead-gen', name: 'Lead Generation', desc: 'Capture leads with a form', icon: 'UserPlusIcon', color: 'bg-blue-50 border-blue-200' },
  { id: 'webinar', name: 'Webinar Signup', desc: 'Register attendees', icon: 'VideoCameraIcon', color: 'bg-purple-50 border-purple-200' },
  { id: 'product', name: 'Product Launch', desc: 'Showcase a new product', icon: 'RocketLaunchIcon', color: 'bg-orange-50 border-orange-200' },
  { id: 'promo', name: 'Promotional Offer', desc: 'Flash sales & discounts', icon: 'TagIcon', color: 'bg-pink-50 border-pink-200' },
  { id: 'course', name: 'Course Enrollment', desc: 'Drive course sign-ups', icon: 'AcademicCapIcon', color: 'bg-teal-50 border-teal-200' },
];

const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];

const mockPages: LandingPage[] = [];

const templateBgMap: Record<string, string> = {
  'blank': 'from-gray-100 to-gray-200',
  'lead-gen': 'from-blue-100 to-blue-200',
  'webinar': 'from-purple-100 to-purple-200',
  'product': 'from-orange-100 to-orange-200',
  'promo': 'from-pink-100 to-pink-200',
  'course': 'from-teal-100 to-teal-200',
};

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
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-card border border-border rounded-lg hover:bg-muted transition-colors min-w-[160px] justify-between"
      >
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
              <button
                key={b}
                onClick={() => { onChange(b); setOpen(false); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors ${value === b ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted text-foreground'}`}
              >
                <div className={`w-2 h-2 rounded-full ${value === b ? 'bg-primary' : 'bg-muted-foreground'}`} />
                {b}
                {value === b && <Icon name="CheckIcon" size={14} className="ml-auto text-primary" />}
              </button>
            ))}
          </div>
          <div className="border-t border-border p-1">
            {adding ? (
              <div className="px-2 py-1.5 flex gap-1.5">
                <input
                  autoFocus
                  value={newBrand}
                  onChange={e => setNewBrand(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleAdd(); if (e.key === 'Escape') setAdding(false); }}
                  placeholder="Brand name..."
                  className="flex-1 text-xs px-2 py-1 border border-border rounded bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <button onClick={handleAdd} className="text-xs px-2 py-1 bg-primary text-white rounded hover:bg-primary/90">Add</button>
              </div>
            ) : (
              <button
                onClick={() => setAdding(true)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-primary hover:bg-primary/5 rounded-lg transition-colors"
              >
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

export default function LandingPagesPage() {
  const role = crmStore.currentUser.role;
  const [pages, setPages] = useState<LandingPage[]>(mockPages);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [brandView, setBrandView] = useState('1Tech Academy');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showModal, setShowModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editTarget, setEditTarget] = useState<LandingPage | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState('blank');
  const [form, setForm] = useState({ name: '', url: '', status: 'Draft' as PageStatus, brand: '1Tech Academy', campaign: '', template: 'blank' });

  // Direct designer + stored (designed / campaign-created) pages
  const [storedPages, setStoredPages] = useState<StoredLandingPage[]>([]);
  const [showCreateChoice, setShowCreateChoice] = useState(false);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [designerId, setDesignerId] = useState<string | null>(null);
  const [designerName, setDesignerName] = useState('');
  const [designerBrand, setDesignerBrand] = useState('1Tech Academy');
  const [designerSlug, setDesignerSlug] = useState('');
  const [designerDesign, setDesignerDesign] = useState<CampaignDesign>(defaultDesign('Landing Page'));
  const [sourceFilter, setSourceFilter] = useState('All');
  const [detailPage, setDetailPage] = useState<LandingPage | null>(null);

  useEffect(() => {
    setStoredPages(loadLandingPages());
    return subscribeLandingPages(() => setStoredPages(loadLandingPages()));
  }, []);

  const canEdit = ['CRM Admin', 'Digital Marketing', 'Marketing', 'Head of Digital Media', 'Social Media Manager'].includes(role);

  function handleAddBrand(b: string) {
    if (!brands.includes(b)) setBrands(prev => [...prev, b]);
  }

  const storedAsPages: LandingPage[] = storedPages.map(s => ({
    id: s.id,
    name: s.name,
    url: s.url,
    status: s.status,
    visits: s.visits,
    conversions: s.conversions,
    conversionRate: s.visits > 0 ? `${((s.conversions / s.visits) * 100).toFixed(1)}%` : '—',
    brand: s.brand,
    campaign: s.campaign,
    createdAt: s.createdAt,
    lastModified: s.lastModified,
    template: s.template,
    thumbnail: '',
    source: s.source,
    stored: s,
  }));

  const allPages: LandingPage[] = [...storedAsPages, ...pages.map(p => ({ ...p, source: (p.campaign ? 'Campaign' : 'Direct') as 'Direct' | 'Campaign' }))];

  const filtered = allPages.filter((p) => {
    const matchBrand = p.brand === brandView;
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || p.campaign.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || p.status === filterStatus;
    const matchSource = sourceFilter === 'All' || p.source === sourceFilter;
    return matchBrand && matchSearch && matchStatus && matchSource;
  });

  const stats = {
    total: filtered.length,
    published: filtered.filter((p) => p.status === 'Published').length,
    totalVisits: filtered.reduce((a, p) => a + p.visits, 0),
    totalConversions: filtered.reduce((a, p) => a + p.conversions, 0),
  };

  function openDesigner(existing?: StoredLandingPage) {
    if (existing) {
      setDesignerId(existing.id);
      setDesignerName(existing.name);
      setDesignerBrand(existing.brand);
      setDesignerSlug(existing.url.replace('/lp/', ''));
      setDesignerDesign(existing.design);
    } else {
      setDesignerId(null);
      setDesignerName('');
      setDesignerBrand(brandView);
      setDesignerSlug('');
      setDesignerDesign(defaultDesign('Landing Page'));
    }
    setShowCreateChoice(false);
    setDesignerOpen(true);
  }

  function saveDesigner(status: PageStatus) {
    if (!designerName.trim()) return;
    const existing = storedPages.find(p => p.id === designerId);
    const today = new Date().toISOString().slice(0, 10);
    const slug = designerSlug || slugify(designerName);
    upsertLandingPage({
      id: designerId || `LP${Date.now()}`,
      name: designerName,
      url: `/lp/${slug}`,
      status,
      visits: existing?.visits ?? 0,
      conversions: existing?.conversions ?? 0,
      brand: designerBrand,
      campaign: existing?.campaign || '',
      campaignNumber: existing?.campaignNumber,
      source: existing?.source || 'Direct',
      createdAt: existing?.createdAt || today,
      lastModified: today,
      template: existing?.template || 'lead-gen',
      design: { ...designerDesign, slug },
    });
    setDesignerOpen(false);
  }

  function openTemplateModal() {
    setSelectedTemplate('blank');
    setShowTemplateModal(true);
  }

  function proceedFromTemplate() {
    setShowTemplateModal(false);
    setEditTarget(null);
    setForm({ name: '', url: '', status: 'Draft', brand: brandView, campaign: '', template: selectedTemplate });
    setShowModal(true);
  }

  function openEdit(p: LandingPage) {
    setEditTarget(p);
    setForm({ name: p.name, url: p.url, status: p.status, brand: p.brand, campaign: p.campaign, template: p.template });
    setShowModal(true);
  }

  function handleSave() {
    if (!form.name.trim()) return;
    if (editTarget) {
      setPages((prev) => prev.map((p) => p.id === editTarget.id ? { ...p, ...form, lastModified: new Date().toISOString().slice(0, 10) } : p));
    } else {
      const newPage: LandingPage = {
        id: `LP${Date.now()}`,
        name: form.name,
        url: form.url || `/lp/${form.name.toLowerCase().replace(/\s+/g, '-')}`,
        status: form.status,
        visits: 0,
        conversions: 0,
        conversionRate: '—',
        brand: form.brand,
        campaign: form.campaign,
        createdAt: new Date().toISOString().slice(0, 10),
        lastModified: new Date().toISOString().slice(0, 10),
        template: form.template,
        thumbnail: '',
      };
      setPages((prev) => [newPage, ...prev]);
    }
    setShowModal(false);
  }

  function handleDelete(id: string) {
    if (storedPages.some(p => p.id === id)) { removeLandingPage(id); return; }
    setPages((prev) => prev.filter((p) => p.id !== id));
  }

  function handlePublish(id: string) {
    const sp = storedPages.find(p => p.id === id);
    if (sp) { upsertLandingPage({ ...sp, status: 'Published', lastModified: new Date().toISOString().slice(0, 10) }); return; }
    setPages(prev => prev.map(p => p.id === id ? { ...p, status: 'Published' as PageStatus, lastModified: new Date().toISOString().slice(0, 10) } : p));
  }

  function editPage(p: LandingPage) {
    if (p.stored) openDesigner(p.stored);
    else openEdit(p);
  }

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Landing Pages</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Create pages here or from a campaign — then monitor visits and conversions in one place</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <BrandDropdown brands={brands} value={brandView} onChange={setBrandView} onAddBrand={handleAddBrand} />
            {canEdit && (
              <button onClick={() => setShowCreateChoice(true)} className="btn-primary flex items-center gap-2 text-sm">
                <Icon name="PlusIcon" size={16} />
                Create Landing Page
              </button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Pages', value: stats.total, icon: 'GlobeAltIcon', color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Published', value: stats.published, icon: 'CheckCircleIcon', color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Total Visits', value: stats.totalVisits.toLocaleString(), icon: 'EyeIcon', color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Conversions', value: stats.totalConversions.toLocaleString(), icon: 'ArrowTrendingUpIcon', color: 'text-amber-600', bg: 'bg-amber-50' },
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
            <input type="text" placeholder="Search pages or campaigns..." value={search} onChange={(e) => setSearch(e.target.value)} className="input pl-9 w-full text-sm" />
          </div>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input text-sm w-full sm:w-40">
            <option value="All">All Statuses</option>
            <option value="Published">Published</option>
            <option value="Draft">Draft</option>
            <option value="Archived">Archived</option>
          </select>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="input text-sm w-full sm:w-44" aria-label="Filter by source">
            <option value="All">All Sources</option>
            <option value="Direct">Created here</option>
            <option value="Campaign">From campaign</option>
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
                <p className="font-medium">No landing pages found</p>
                <p className="text-sm mt-1">Create your first landing page for {brandView}</p>
              </div>
            ) : filtered.map((p) => {
              const tpl = TEMPLATES.find(t => t.id === p.template) || TEMPLATES[0];
              return (
                <div key={p.id} className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-md transition-shadow group">
                  {/* Page Thumbnail */}
                  <div className={`h-36 bg-gradient-to-br ${templateBgMap[p.template] || 'from-gray-100 to-gray-200'} relative flex items-center justify-center`}>
                    <div className="text-center">
                      <Icon name={tpl.icon as Parameters<typeof Icon>[0]['name']} size={32} className="mx-auto text-gray-400 mb-1" />
                      <p className="text-xs text-gray-500 font-medium">{tpl.name}</p>
                    </div>
                    <div className="absolute top-3 right-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[p.status]}`}>{p.status}</span>
                    </div>
                    <div className="absolute top-3 left-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${p.source === 'Campaign' ? 'bg-emerald-600 text-white' : 'bg-white/80 text-gray-700'}`}>
                        {p.source === 'Campaign' ? 'From campaign' : 'Created here'}
                      </span>
                    </div>
                    {canEdit && (
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <button onClick={() => editPage(p)} className="px-3 py-1.5 bg-white text-gray-800 text-xs font-medium rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1">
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
                  {/* Card Body */}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <h3 className="font-semibold text-foreground text-sm leading-tight">{p.name}</h3>
                        <p className="text-xs text-muted-foreground mt-0.5">{p.campaign || 'No campaign'}</p>
                      </div>
                      {canEdit && (
                        <button onClick={() => handleDelete(p.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors flex-shrink-0">
                          <Icon name="TrashIcon" size={14} />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground border-t border-border pt-3 mt-3">
                      <div className="flex items-center gap-1">
                        <Icon name="EyeIcon" size={12} />
                        <span>{p.visits.toLocaleString()} visits</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Icon name="ArrowTrendingUpIcon" size={12} />
                        <span>{p.conversionRate} conv.</span>
                      </div>
                      <button onClick={() => setDetailPage(p)} className="ml-auto text-xs text-primary hover:underline">Performance</button>
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Create New Card */}
            {canEdit && (
              <button onClick={() => setShowCreateChoice(true)} className="border-2 border-dashed border-border rounded-xl h-[220px] flex flex-col items-center justify-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors group">
                <div className="w-10 h-10 rounded-full bg-muted group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                  <Icon name="PlusIcon" size={20} />
                </div>
                <span className="text-sm font-medium">Create New Page</span>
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
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Page Name</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Campaign</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Source</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Visits</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Conversions</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Conv. Rate</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">Modified</th>
                    {canEdit && <th className="text-right px-4 py-3 font-medium text-muted-foreground">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.length === 0 ? (
                    <tr><td colSpan={canEdit ? 9 : 8} className="text-center py-12 text-muted-foreground">No landing pages found</td></tr>
                  ) : filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <Icon name="GlobeAltIcon" size={16} className="text-primary" />
                          </div>
                          <div>
                            <button onClick={() => setDetailPage(p)} className="font-medium text-foreground hover:text-primary text-left">{p.name}</button>
                            <p className="text-xs text-muted-foreground">{p.url}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{p.campaign || '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${p.source === 'Campaign' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                          {p.source === 'Campaign' ? 'From campaign' : 'Created here'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[p.status]}`}>{p.status}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">{p.visits.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-foreground">{p.conversions.toLocaleString()}</td>
                      <td className="px-4 py-3 text-right text-foreground">{p.conversionRate}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.lastModified}</td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => editPage(p)} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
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

      {/* Create choice: design here OR via a campaign */}
      {showCreateChoice && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-xl">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <div>
                <h2 className="font-semibold text-foreground text-lg">Create a landing page</h2>
                <p className="text-sm text-muted-foreground mt-0.5">Choose how you want to build it</p>
              </div>
              <button onClick={() => setShowCreateChoice(false)} aria-label="Close" className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button onClick={() => openDesigner()} className="text-left p-4 rounded-xl border-2 border-border hover:border-primary hover:shadow-md transition-all">
                <div className="w-11 h-11 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-3"><Icon name="PaintBrushIcon" size={22} /></div>
                <p className="font-semibold text-foreground">Design it here</p>
                <p className="text-xs text-muted-foreground mt-1">Open the page designer, customise blocks and styling, then publish.</p>
              </button>
              <Link href="/campaigns" className="text-left p-4 rounded-xl border-2 border-border hover:border-primary hover:shadow-md transition-all block">
                <div className="w-11 h-11 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3"><Icon name="EnvelopeIcon" size={22} /></div>
                <p className="font-semibold text-foreground">Create via a campaign</p>
                <p className="text-xs text-muted-foreground mt-1">Start a Landing Page campaign. It will appear here automatically for tracking.</p>
              </Link>
            </div>
            <div className="px-5 pb-5">
              <button onClick={openTemplateModal} className="text-xs text-muted-foreground hover:text-primary underline">Quick-add a basic page from a template instead</button>
            </div>
          </div>
        </div>
      )}

      {/* Direct landing page designer */}
      {designerOpen && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-card">
            <button onClick={() => setDesignerOpen(false)} aria-label="Close designer" className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">Landing Page</span>
            <input value={designerName} onChange={e => setDesignerName(e.target.value)} placeholder="Page name"
              className="flex-1 min-w-[160px] max-w-xs px-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            <div className="flex items-center gap-1 text-sm">
              <span className="text-muted-foreground">/lp/</span>
              <input value={designerSlug || slugify(designerName)} onChange={e => setDesignerSlug(slugify(e.target.value))} placeholder="page-slug"
                className="w-40 px-2 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            </div>
            <select value={designerBrand} onChange={e => setDesignerBrand(e.target.value)} aria-label="Brand"
              className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background">
              {brands.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            <div className="ml-auto flex items-center gap-2">
              <button onClick={() => saveDesigner('Draft')} disabled={!designerName.trim()} className="btn-secondary text-xs">Save Draft</button>
              <button onClick={() => saveDesigner('Published')} disabled={!designerName.trim()} className="btn-primary text-xs">Publish</button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="max-w-6xl mx-auto">
              <CampaignDesigner design={designerDesign} onChange={setDesignerDesign} />
            </div>
          </div>
        </div>
      )}

      {/* Performance detail panel */}
      {detailPage && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <div>
                <h2 className="font-semibold text-foreground">{detailPage.name}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{detailPage.url}</p>
              </div>
              <button onClick={() => setDetailPage(null)} aria-label="Close" className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Visits', value: detailPage.visits.toLocaleString() },
                  { label: 'Conversions', value: detailPage.conversions.toLocaleString() },
                  { label: 'Conv. rate', value: detailPage.conversionRate },
                ].map(m => (
                  <div key={m.label} className="bg-muted/40 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-foreground">{m.value}</p>
                    <p className="text-xs text-muted-foreground">{m.label}</p>
                  </div>
                ))}
              </div>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between"><dt className="text-muted-foreground">Status</dt><dd><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[detailPage.status]}`}>{detailPage.status}</span></dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Source</dt><dd className="text-foreground">{detailPage.source === 'Campaign' ? 'Created from a campaign' : 'Created in Landing Pages'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Campaign</dt><dd className="text-foreground">{detailPage.campaign || '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Brand</dt><dd className="text-foreground">{detailPage.brand}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Created</dt><dd className="text-foreground">{detailPage.createdAt}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Last modified</dt><dd className="text-foreground">{detailPage.lastModified}</dd></div>
              </dl>
              {detailPage.source === 'Campaign' && (
                <Link href="/campaigns" className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                  <Icon name="EnvelopeIcon" size={14} /> View in Campaigns
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Template Picker Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-2xl">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <div>
                <h2 className="font-semibold text-foreground text-lg">Choose a Template</h2>
                <p className="text-sm text-muted-foreground mt-0.5">Select a starting point for your landing page</p>
              </div>
              <button onClick={() => setShowTemplateModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {TEMPLATES.map(t => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTemplate(t.id)}
                  className={`p-4 rounded-xl border-2 text-left transition-all ${selectedTemplate === t.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}
                >
                  <div className={`w-10 h-10 rounded-lg ${t.color} border flex items-center justify-center mb-3`}>
                    <Icon name={t.icon as Parameters<typeof Icon>[0]['name']} size={20} className="text-gray-600" />
                  </div>
                  <p className="font-medium text-foreground text-sm">{t.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t.desc}</p>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-border">
              <button onClick={() => setShowTemplateModal(false)} className="btn-secondary text-sm">Cancel</button>
              <button onClick={proceedFromTemplate} className="btn-primary text-sm flex items-center gap-2">
                Continue
                <Icon name="ArrowRightIcon" size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-semibold text-foreground">{editTarget ? 'Edit Landing Page' : 'Create Landing Page'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              {!editTarget && (
                <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg">
                  <div className={`w-8 h-8 rounded-lg ${TEMPLATES.find(t => t.id === form.template)?.color || 'bg-gray-50'} border flex items-center justify-center`}>
                    <Icon name={(TEMPLATES.find(t => t.id === form.template)?.icon || 'DocumentIcon') as Parameters<typeof Icon>[0]['name']} size={16} className="text-gray-600" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-foreground">{TEMPLATES.find(t => t.id === form.template)?.name}</p>
                    <p className="text-xs text-muted-foreground">Template selected</p>
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Page Name *</label>
                <input type="text" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="input w-full text-sm" placeholder="Enter page name" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">URL Slug</label>
                <input type="text" value={form.url} onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))} className="input w-full text-sm" placeholder="/lp/page-name" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Campaign</label>
                <input type="text" value={form.campaign} onChange={(e) => setForm((p) => ({ ...p, campaign: e.target.value }))} className="input w-full text-sm" placeholder="Associated campaign" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Status</label>
                  <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as PageStatus }))} className="input w-full text-sm">
                    <option value="Draft">Draft</option>
                    <option value="Published">Published</option>
                    <option value="Archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Brand</label>
                  <select value={form.brand} onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))} className="input w-full text-sm">
                    {brands.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-border">
              <button onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleSave} className="flex-1 btn-primary text-sm">{editTarget ? 'Save Changes' : 'Create Page'}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
