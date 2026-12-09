'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore, ROLE_VENDOR_WRITE, ROLE_CONTACT_CONVERT } from '@/lib/crmStore';
import {
  fetchVendors, upsertVendor, deleteVendor,
  subscribeToVendors, exportToCSV, VendorRow,
} from '@/lib/supabase/crmService';

type BrandView = 'Qwikkie';
type ViewMode = 'Contacts' | 'Vendors';

const stageColors: Record<string, string> = {
  Prospect: 'bg-gray-100 text-gray-600',
  Lead: 'bg-sky-100 text-sky-700',
  Qualified: 'bg-blue-100 text-blue-700',
  Onboarding: 'bg-amber-100 text-amber-700',
  Active: 'bg-green-100 text-green-700',
  Inactive: 'bg-red-100 text-red-700',
};

const slaColors: Record<string, string> = {
  Pending: 'bg-amber-100 text-amber-700',
  Signed: 'bg-green-100 text-green-700',
  'Not Required': 'bg-gray-100 text-gray-600',
};

const STAGES = ['Prospect', 'Lead', 'Qualified', 'Onboarding', 'Active', 'Inactive'] as const;
const SLA_STATUSES = ['Pending', 'Signed', 'Not Required'] as const;
const pipelineStages = ['Prospect', 'Lead', 'Qualified', 'Onboarding', 'Active'] as const;
const BRANDS: BrandView[] = ['Qwikkie'];

interface Toast { id: number; msg: string; type: 'success' | 'info' }

export default function VendorManagementPage() {
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStage, setFilterStage] = useState('All');
  const [activeTab, setActiveTab] = useState<'list' | 'pipeline'>('list');
  const [brandView, setBrandView] = useState<BrandView>('Qwikkie');
  const [viewMode, setViewMode] = useState<ViewMode>('Vendors');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 8;
  const [showModal, setShowModal] = useState(false);
  const [editTarget, setEditTarget] = useState<VendorRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VendorRow | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [form, setForm] = useState({
    businessName: '', contactName: '', email: '', phone: '',
    businessContact: '', address: '', stage: 'Prospect' as typeof STAGES[number], slaStatus: 'Not Required' as typeof SLA_STATUSES[number],
    brand: 'Qwikkie' as BrandView,
  });
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const canWrite = ROLE_VENDOR_WRITE[currentUser.role] ?? false;
  const canConvert = ROLE_CONTACT_CONVERT[currentUser.role] ?? false;
  // Legacy Customer Support agents keep a view-only vendors list; Head of Customer
  // Support now has full vendor module access (write enabled via ROLE_VENDOR_WRITE)
  const isViewOnlySupport = currentUser.role === 'Customer Support';
  // BDM Support can add/edit contacts but not vendors
  const canAddContact = canWrite || currentUser.role === 'BDM_Support';

  // Contact-to-vendor conversion
  const [convertTarget, setConvertTarget] = useState<VendorRow | null>(null);

  const filteredVendors = vendors.filter(v => {
    const matchSearch = !search || v.business_name.toLowerCase().includes(search.toLowerCase()) || v.contact_name.toLowerCase().includes(search.toLowerCase());
    const matchStage = filterStage === 'All' || v.stage === filterStage;
    const matchView = (isViewOnlySupport || viewMode === 'Vendors')
      ? ['Onboarding', 'Active'].includes(v.stage)
      : ['Prospect', 'Lead', 'Qualified'].includes(v.stage);
    return matchSearch && matchStage && matchView;
  });

  const totalPages = Math.max(1, Math.ceil(filteredVendors.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedVendors = filteredVendors.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    const data = await fetchVendors({
      stage: filterStage !== 'All' ? filterStage : undefined,
      search: search || undefined,
    });
    setVendors(data);
    crmStore.syncVendorStages(data.map(v => ({ stage: v.stage })));
    setLoading(false);
  }, [filterStage, search]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = subscribeToVendors(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadData();
    });
    return unsub;
  }, [loadData]);

  useEffect(() => { setCurrentPage(1); }, [search, filterStage, viewMode, activeTab]);

  function openCreate() {
    setEditTarget(null);
    setForm({ businessName: '', contactName: '', email: '', phone: '', businessContact: '', address: '', stage: 'Prospect', slaStatus: 'Not Required', brand: brandView });
    setShowModal(true);
  }

  function openEdit(v: VendorRow) {
    setEditTarget(v);
    setForm({
      businessName: v.business_name, contactName: v.contact_name, email: v.email || '', phone: v.phone || '',
      businessContact: v.business_contact || '', address: v.address || '',
      stage: v.stage as typeof STAGES[number], slaStatus: v.sla_status as typeof SLA_STATUSES[number],
      brand: ((v as any).brand as BrandView) || 'Qwikkie',
    });
    setShowModal(true);
  }

  // Open convert modal: pre-fill form from contact, set stage to Onboarding
  function openConvertToVendor(v: VendorRow) {
    setConvertTarget(v);
  }

  async function confirmConvertToVendor() {
    if (!convertTarget) return;
    await upsertVendor({
      vendor_number: convertTarget.vendor_number,
      business_name: convertTarget.business_name,
      contact_name: convertTarget.contact_name,
      email: convertTarget.email,
      phone: convertTarget.phone,
      business_contact: convertTarget.business_contact,
      address: convertTarget.address,
      stage: 'Onboarding',
      sla_status: 'Pending',
    } as any);
    addToast(`"${convertTarget.business_name}" converted to Vendor (Onboarding)`);
    crmStore.addActivity({
      type: 'vendor',
      message: `Contact "${convertTarget.business_name}" converted to Vendor (Onboarding)`,
      actor: crmStore.currentUser.name,
      time: 'just now',
      icon: 'ArrowRightCircleIcon',
      color: 'text-green-500',
      bg: 'bg-green-50',
      brand: ((convertTarget as any).brand || 'Qwikkie') as any,
    });
    setConvertTarget(null);
    loadData();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.businessName.trim()) return;
    if (editTarget) {
      await upsertVendor({
        vendor_number: editTarget.vendor_number,
        business_name: form.businessName,
        contact_name: form.contactName,
        email: form.email,
        phone: form.phone,
        business_contact: form.businessContact,
        address: form.address,
        stage: form.stage,
        sla_status: form.slaStatus,
        brand: form.brand,
      } as any);
      addToast(`Vendor "${form.businessName}" updated`);
      crmStore.addActivity({
        type: 'vendor',
        message: `Vendor "${form.businessName}" updated (stage: ${form.stage}, SLA: ${form.slaStatus})`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'PencilSquareIcon',
        color: 'text-blue-500',
        bg: 'bg-blue-50',
        brand: form.brand as any,
      });
    } else {
      const num = `VD${Date.now()}`;
      await upsertVendor({
        vendor_number: num,
        business_name: form.businessName,
        contact_name: form.contactName,
        email: form.email,
        phone: form.phone,
        business_contact: form.businessContact,
        address: form.address,
        stage: form.stage,
        sla_status: form.slaStatus,
        added_date: new Date().toISOString().split('T')[0],
        brand: form.brand,
      } as any);
      addToast(`Vendor "${form.businessName}" added`);
      crmStore.addActivity({
        type: 'vendor',
        message: `New vendor "${form.businessName}" added (stage: ${form.stage})`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'BuildingStorefrontIcon',
        color: 'text-purple-500',
        bg: 'bg-purple-50',
        brand: form.brand as any,
      });
    }
    setShowModal(false);
    loadData();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    await deleteVendor(deleteTarget.id);
    addToast('Vendor removed', 'info');
    crmStore.addActivity({
      type: 'vendor',
      message: `Vendor "${deleteTarget.business_name}" removed`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'TrashIcon',
      color: 'text-red-500',
      bg: 'bg-red-50',
      brand: ((deleteTarget as any).brand || 'Qwikkie') as any,
    });
    setDeleteTarget(null);
    loadData();
  }

  async function updateStage(v: VendorRow, stage: string) {
    await upsertVendor({ vendor_number: v.vendor_number, stage });
    addToast(`${v.business_name} moved to ${stage}`);
    crmStore.addActivity({
      type: 'vendor',
      message: `Vendor "${v.business_name}" moved to ${stage}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'ArrowPathIcon',
      color: 'text-amber-500',
      bg: 'bg-amber-50',
      brand: ((v as any).brand || 'Qwikkie') as any,
    });
    loadData();
  }

  async function updateSLA(v: VendorRow, sla: string) {
    await upsertVendor({ vendor_number: v.vendor_number, sla_status: sla });
    addToast(`SLA status updated to ${sla}`);
    crmStore.addActivity({
      type: 'vendor',
      message: `Vendor "${v.business_name}" SLA status set to ${sla}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'DocumentTextIcon',
      color: 'text-sky-500',
      bg: 'bg-sky-50',
      brand: ((v as any).brand || 'Qwikkie') as any,
    });
    loadData();
  }

  function handleExport() {
    const rows = filteredVendors.map(v => ({
      ID: v.vendor_number,
      'Business Name': v.business_name,
      'Contact Name': v.contact_name,
      Email: v.email || '—',
      Phone: v.phone || '—',
      Address: v.address || '—',
      Stage: v.stage,
      'SLA Status': v.sla_status,
      Brand: (v as any).brand || brandView,
      'Added Date': v.added_date || '—',
    }));
    exportToCSV(rows, 'vendors_report');
    addToast('Export downloaded');
  }

  return (
    <AppLayout currentPath="/vendor-management">
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* View Mode Toggle — prominent tab buttons */}
        {!isViewOnlySupport && (
        <div className="flex items-center gap-1 p-1 bg-muted rounded-xl w-fit">
          <button
            onClick={() => { setViewMode('Contacts'); setSearch(''); setFilterStage('All'); setCurrentPage(1); setActiveTab('list'); }}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
              viewMode === 'Contacts' ?'bg-card shadow text-foreground border border-border' :'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon name="UserGroupIcon" size={16} />
            Contacts
            {viewMode === 'Contacts' && currentUser.role !== 'BDM_Support' && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                Convert here
              </span>
            )}
          </button>
          <button
            onClick={() => { setViewMode('Vendors'); setSearch(''); setFilterStage('All'); setCurrentPage(1); setActiveTab('list'); }}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold transition-all ${
              viewMode === 'Vendors'
                ? 'bg-card shadow text-foreground border border-border' :'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon name="BuildingStorefrontIcon" size={16} />
            Vendors
          </button>
        </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Vendor Management</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Vendor lifecycle management · Qwikkie</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5">
              <Icon name="ArrowDownTrayIcon" size={15} />
              Export CSV
            </button>
            {canWrite ? (
              <button onClick={openCreate} className="btn-primary text-xs gap-1.5">
                <Icon name="PlusIcon" size={15} />
                Add Vendor
              </button>
            ) : canAddContact && viewMode === 'Contacts' ? (
              <button onClick={openCreate} className="btn-primary text-xs gap-1.5">
                <Icon name="PlusIcon" size={15} />
                Add Contact
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700 flex items-center gap-1.5">
                <Icon name="EyeIcon" size={13} />
                View Only
              </span>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: viewMode === 'Contacts' && !isViewOnlySupport ? 'Total Contacts' : 'Total Vendors', value: filteredVendors.length.toString(), icon: 'BuildingOfficeIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Active', value: filteredVendors.filter(v => v.stage === 'Active').length.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Onboarding', value: filteredVendors.filter(v => v.stage === 'Onboarding').length.toString(), icon: 'ArrowPathIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Pending SLA', value: filteredVendors.filter(v => v.sla_status === 'Pending').length.toString(), icon: 'DocumentTextIcon', color: 'bg-red-50 border-red-200 text-red-700' },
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
            {(['list', 'pipeline'] as const).map(tab => (
              <button key={tab} onClick={() => { setActiveTab(tab); setSearch(''); setFilterStage('All'); setCurrentPage(1); }}
                className={`py-3 text-sm font-medium border-b-2 transition-colors capitalize ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                {tab === 'list' ? 'Vendor List' : 'Pipeline View'}
              </button>
            ))}
          </div>

          {activeTab === 'list' && (
            <>
              <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="font-semibold text-foreground">All {viewMode}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select value={filterStage} onChange={e => setFilterStage(e.target.value)}
                    className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                    <option value="All">All Stages</option>
                    {STAGES.map(s => <option key={s}>{s}</option>)}
                  </select>
                  <div className="relative">
                    <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input type="text" placeholder="Search vendors..." value={search} onChange={e => setSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
                  </div>
                </div>
              </div>
              {loading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading vendors...</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/40">
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Business</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contact</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Stage</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">SLA</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Added</th>
                        <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {pagedVendors.length === 0 ? (
                        <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">No {viewMode.toLowerCase()} found</td></tr>
                      ) : pagedVendors.map(v => (
                        <tr key={v.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-medium text-foreground">{v.business_name}</p>
                            <p className="text-xs text-muted-foreground">{v.vendor_number}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-foreground">{v.contact_name}</p>
                            <p className="text-xs text-muted-foreground">{v.email || '—'}</p>
                          </td>
                          <td className="px-4 py-3">
                            {canWrite ? (
                              <select value={v.stage} onChange={e => updateStage(v, e.target.value)}
                                className={`text-xs font-medium px-2 py-0.5 rounded-full border-0 cursor-pointer focus:outline-none ${stageColors[v.stage]}`}>
                                {STAGES.map(s => <option key={s}>{s}</option>)}
                              </select>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${stageColors[v.stage]}`}>{v.stage}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {canWrite ? (
                              <select value={v.sla_status} onChange={e => updateSLA(v, e.target.value)}
                                className={`text-xs font-medium px-2 py-0.5 rounded-full border-0 cursor-pointer focus:outline-none ${slaColors[v.sla_status]}`}>
                                {SLA_STATUSES.map(s => <option key={s}>{s}</option>)}
                              </select>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${slaColors[v.sla_status]}`}>{v.sla_status}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{v.added_date || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {/* Convert to Vendor button — only for authorized BDM roles, NOT BDM Support */}
                              {viewMode === 'Contacts' && canConvert && (
                                <button
                                  onClick={() => openConvertToVendor(v)}
                                  className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
                                  title="Convert to Vendor"
                                >
                                  <Icon name="ArrowRightCircleIcon" size={13} />
                                  → Vendor
                                </button>
                              )}
                              {/* BDM Support: show disabled convert button */}
                              {viewMode === 'Contacts' && !canConvert && currentUser.role === 'BDM_Support' && (
                                <span
                                  className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-400 cursor-not-allowed"
                                  title="Only authorized BDM can convert contacts to vendors"
                                >
                                  <Icon name="LockClosedIcon" size={13} />
                                  Convert
                                </span>
                              )}
                              {canWrite && (
                                <>
                                  <button onClick={() => openEdit(v)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                                    <Icon name="PencilIcon" size={14} />
                                  </button>
                                  <button onClick={() => setDeleteTarget(v)} className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                                    <Icon name="TrashIcon" size={14} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredVendors.length > PAGE_SIZE && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                      <p className="text-xs text-muted-foreground">
                        Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredVendors.length)} of {filteredVendors.length}
                      </p>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          disabled={safePage === 1}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Previous
                        </button>
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                          <button
                            key={p}
                            onClick={() => setCurrentPage(p)}
                            className={`w-7 h-7 text-xs font-medium rounded-lg ${p === safePage ? 'bg-primary text-white' : 'border border-border hover:bg-muted'}`}
                          >
                            {p}
                          </button>
                        ))}
                        <button
                          onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                          disabled={safePage === totalPages}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {activeTab === 'pipeline' && (
            <div className="p-4">
              <div className="grid grid-cols-5 gap-3">
                {pipelineStages.map(stage => {
                  const stageVendors = vendors.filter(v => v.stage === stage);
                  return (
                    <div key={stage} className="space-y-2">
                      <div className="flex items-center justify-between mb-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${stageColors[stage]}`}>{stage}</span>
                        <span className="text-xs text-muted-foreground">{stageVendors.length}</span>
                      </div>
                      {stageVendors.map(v => (
                        <div key={v.id} className="card border border-border p-3 text-xs space-y-1">
                          <p className="font-medium text-foreground truncate">{v.business_name}</p>
                          <p className="text-muted-foreground truncate">{v.contact_name}</p>
                          <span className={`inline-block px-1.5 py-0.5 rounded text-xs ${slaColors[v.sla_status]}`}>{v.sla_status}</span>
                        </div>
                      ))}
                      {stageVendors.length === 0 && (
                        <div className="border-2 border-dashed border-border rounded-lg p-3 text-center text-xs text-muted-foreground">No vendors</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create/Edit Modal */}
      {showModal && (canWrite || (canAddContact && viewMode === 'Contacts')) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit' : 'Add'} {viewMode === 'Contacts' && !canWrite ? 'Contact' : 'Vendor'}</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                <div className="flex items-center gap-2">
                  {BRANDS.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, brand }))}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        form.brand === brand
                          ? 'bg-orange-500 text-white border-orange-500' : 'border-border text-muted-foreground hover:border-primary'
                      }`}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Business Name *</label>
                  <input value={form.businessName} onChange={e => setForm(f => ({ ...f, businessName: e.target.value }))}
                    placeholder="e.g. TechBridge Solutions"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Contact Name</label>
                  <input value={form.contactName} onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))}
                    placeholder="e.g. Emeka Obi"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Email</label>
                  <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    placeholder="email@example.com"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Phone</label>
                  <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    placeholder="+234 800 000 0000"
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Address</label>
                <input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Business address"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Stage</label>
                  <select value={form.stage} onChange={e => setForm(f => ({ ...f, stage: e.target.value as typeof STAGES[number] }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {STAGES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">SLA Status</label>
                  <select value={form.slaStatus} onChange={e => setForm(f => ({ ...f, slaStatus: e.target.value as typeof SLA_STATUSES[number] }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {SLA_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" className="flex-1 btn-primary text-sm">{editTarget ? 'Update' : `Add ${viewMode === 'Contacts' && !canWrite ? 'Contact' : 'Vendor'}`}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Convert Contact → Vendor Modal */}
      {convertTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                <Icon name="ArrowRightCircleIcon" size={20} className="text-green-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">Convert to Vendor</h2>
                <p className="text-xs text-muted-foreground">Qwikkie Platform</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-2">
              Convert <strong className="text-foreground">{convertTarget.business_name}</strong> ({convertTarget.contact_name}) from a Contact to a Vendor?
            </p>
            <p className="text-xs text-muted-foreground mb-5">
              All existing details will be preserved. The stage will be set to <strong>Onboarding</strong> and SLA status to <strong>Pending</strong>. No re-typing required.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setConvertTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={confirmConvertToVendor} className="flex-1 btn-primary text-sm flex items-center justify-center gap-1.5">
                <Icon name="ArrowRightCircleIcon" size={14} />
                Convert to Vendor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Remove Vendor</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to remove <strong>{deleteTarget.business_name}</strong>?</p>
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
