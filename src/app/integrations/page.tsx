'use client';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore, UserRole } from '@/lib/crmStore';

interface Integration {
  id: string;
  name: string;
  description: string;
  category: string;
  status: 'Connected' | 'Disconnected' | 'Pending';
  icon: string;
  color: string;
  bgColor: string;
  url?: string;
  apiKey?: string;
  isCustom?: boolean;
  connectedAt?: string;
  syncStatus?: 'Syncing' | 'Synced' | 'Error' | 'Idle';
  lastSync?: string;
  errorMsg?: string;
}

const statusColors: Record<Integration['status'], string> = {
  Connected: 'bg-green-100 text-green-700',
  Disconnected: 'bg-gray-100 text-gray-600',
  Pending: 'bg-amber-100 text-amber-700',
};

const statusDot: Record<Integration['status'], string> = {
  Connected: 'bg-green-500',
  Disconnected: 'bg-gray-400',
  Pending: 'bg-amber-500',
};

const syncColors: Record<string, string> = {
  Syncing: 'text-blue-600',
  Synced: 'text-green-600',
  Error: 'text-red-600',
  Idle: 'text-gray-500',
};

// Role-based permissions for Integrations module
const INTEGRATION_PERMISSIONS: Record<UserRole, { canView: boolean; canConfigure: boolean; canAdd: boolean; canDelete: boolean; canToggle: boolean }> = {
  'CRM Admin':              { canView: true,  canConfigure: true,  canAdd: true,  canDelete: true,  canToggle: true },
  'Head of Digital Media': { canView: true, canConfigure: true, canAdd: false, canDelete: false, canToggle: true },
  'Digital Marketing':      { canView: true,  canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'BDM':                    { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'BDM_Academy':            { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'BDM_Qwikkie':            { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'BDM_Support':            { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'Customer Support':       { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
  'Management':             { canView: true,  canConfigure: false, canAdd: false, canDelete: false, canToggle: false },
};

const DEFAULT_INTEGRATIONS: Integration[] = [
  {
    id: 'int-001',
    name: '1Tech Academy LMS',
    description: 'Connect to the 1Tech Academy Learning Management System to sync student data, course enrollments, and progress tracking.',
    category: '1Tech Academy',
    status: 'Connected',
    icon: 'AcademicCapIcon',
    color: 'text-yellow-700',
    bgColor: 'bg-yellow-50',
    url: 'https://lms.1techacademy.com',
    connectedAt: '2026-08-01',
    syncStatus: 'Synced',
    lastSync: '2026-09-29 09:45',
  },
  {
    id: 'int-002',
    name: 'Qwikkie App',
    description: 'Integrate with the Qwikkie e-commerce platform to manage orders, customers, vendors, and delivery workflows.',
    category: 'Qwikkie',
    status: 'Connected',
    icon: 'ShoppingBagIcon',
    color: 'text-purple-700',
    bgColor: 'bg-purple-50',
    url: 'https://app.qwikkie.com',
    connectedAt: '2026-08-05',
    syncStatus: 'Synced',
    lastSync: '2026-09-29 10:12',
  },
  {
    id: 'int-003',
    name: 'WhatsApp Business',
    description: 'Connect WhatsApp Business API to send automated messages, notifications, and support conversations directly from the CRM.',
    category: 'Messaging',
    status: 'Pending',
    icon: 'ChatBubbleLeftEllipsisIcon',
    color: 'text-green-700',
    bgColor: 'bg-green-50',
    url: 'https://business.whatsapp.com',
    syncStatus: 'Idle',
  },
];

const CATEGORIES = ['All', '1Tech Academy', 'Qwikkie', 'Messaging', 'Custom'];

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

interface ConfigModal {
  integration: Integration;
  url: string;
  apiKey: string;
}

export default function IntegrationsPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [integrations, setIntegrations] = useState<Integration[]>(DEFAULT_INTEGRATIONS);
  const [filterCategory, setFilterCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [configModal, setConfigModal] = useState<ConfigModal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Integration | null>(null);
  const [addForm, setAddForm] = useState({
    name: '',
    description: '',
    category: 'Custom',
    url: '',
    apiKey: '',
  });
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  const perms = INTEGRATION_PERMISSIONS[currentUser.role] ?? { canView: false, canConfigure: false, canAdd: false, canDelete: false, canToggle: false };

  // Block unauthorized access
  if (!perms.canView) {
    return (
      <AppLayout currentPath="/integrations">
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
            <Icon name="LockClosedIcon" size={28} className="text-red-600" />
          </div>
          <h2 className="text-xl font-bold text-foreground mb-2">Access Restricted</h2>
          <p className="text-sm text-muted-foreground max-w-sm mb-6">
            You do not have permission to view the Integrations module. Please contact your CRM Admin if you need access.
          </p>
          <button onClick={() => router.push('/crm-dashboard')} className="btn-primary text-sm">
            Return to Dashboard
          </button>
        </div>
      </AppLayout>
    );
  }

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  function toggleStatus(integration: Integration) {
    if (!perms.canToggle) { addToast('You do not have permission to toggle integrations', 'error'); return; }
    const next: Integration['status'] = integration.status === 'Connected' ? 'Disconnected' : 'Connected';
    setIntegrations(prev => prev.map(i => i.id === integration.id ? { ...i, status: next, connectedAt: next === 'Connected' ? new Date().toISOString().split('T')[0] : undefined, syncStatus: next === 'Connected' ? 'Idle' : 'Idle' } : i));
    addToast(`${integration.name} ${next === 'Connected' ? 'connected' : 'disconnected'}`);
    // Log activity
    crmStore.addActivity({
      type: 'project',
      message: `Integration "${integration.name}" ${next === 'Connected' ? 'connected' : 'disconnected'} by ${currentUser.name}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'LinkIcon',
      color: 'text-blue-500',
      bg: 'bg-blue-50',
    });
  }

  function openConfig(integration: Integration) {
    if (!perms.canConfigure) { addToast('You do not have permission to configure integrations', 'error'); return; }
    setConfigModal({ integration, url: integration.url || '', apiKey: integration.apiKey || '' });
  }

  function saveConfig() {
    if (!configModal) return;
    setIntegrations(prev => prev.map(i => i.id === configModal.integration.id ? { ...i, url: configModal.url, apiKey: configModal.apiKey } : i));
    addToast(`${configModal.integration.name} settings saved`);
    crmStore.addActivity({
      type: 'project',
      message: `Integration "${configModal.integration.name}" configured by ${currentUser.name}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'Cog6ToothIcon',
      color: 'text-indigo-500',
      bg: 'bg-indigo-50',
    });
    setConfigModal(null);
  }

  function simulateSync(integration: Integration) {
    if (!perms.canConfigure) { addToast('You do not have permission to trigger sync', 'error'); return; }
    setIntegrations(prev => prev.map(i => i.id === integration.id ? { ...i, syncStatus: 'Syncing' } : i));
    setTimeout(() => {
      setIntegrations(prev => prev.map(i => i.id === integration.id ? { ...i, syncStatus: 'Synced', lastSync: new Date().toISOString().replace('T', ' ').slice(0, 16) } : i));
      addToast(`${integration.name} sync completed`);
    }, 2000);
  }

  function validateAdd() {
    const errors: Record<string, string> = {};
    if (!addForm.name.trim()) errors.name = 'Integration name is required';
    if (!addForm.description.trim()) errors.description = 'Description is required';
    return errors;
  }

  function handleAddIntegration(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.canAdd) { addToast('You do not have permission to add integrations', 'error'); return; }
    const errors = validateAdd();
    if (Object.keys(errors).length > 0) { setAddErrors(errors); return; }
    const newIntegration: Integration = {
      id: `int-${Date.now()}`,
      name: addForm.name.trim(),
      description: addForm.description.trim(),
      category: addForm.category,
      status: 'Disconnected',
      icon: 'LinkIcon',
      color: 'text-indigo-700',
      bgColor: 'bg-indigo-50',
      url: addForm.url.trim() || undefined,
      apiKey: addForm.apiKey.trim() || undefined,
      isCustom: true,
      syncStatus: 'Idle',
    };
    setIntegrations(prev => [...prev, newIntegration]);
    addToast(`"${addForm.name}" integration added`);
    crmStore.addActivity({
      type: 'project',
      message: `New integration "${addForm.name}" added by ${currentUser.name}`,
      actor: currentUser.name,
      time: 'just now',
      icon: 'PlusCircleIcon',
      color: 'text-green-500',
      bg: 'bg-green-50',
    });
    setAddForm({ name: '', description: '', category: 'Custom', url: '', apiKey: '' });
    setAddErrors({});
    setShowAddModal(false);
  }

  function handleDelete() {
    if (!deleteTarget) return;
    if (!perms.canDelete) { addToast('You do not have permission to remove integrations', 'error'); setDeleteTarget(null); return; }
    setIntegrations(prev => prev.filter(i => i.id !== deleteTarget.id));
    addToast(`${deleteTarget.name} removed`, 'info');
    setDeleteTarget(null);
  }

  const filtered = integrations.filter(i => {
    const matchSearch = i.name.toLowerCase().includes(search.toLowerCase()) || i.description.toLowerCase().includes(search.toLowerCase());
    const matchCategory = filterCategory === 'All' || i.category === filterCategory;
    return matchSearch && matchCategory;
  });

  const connectedCount = integrations.filter(i => i.status === 'Connected').length;
  const pendingCount = integrations.filter(i => i.status === 'Pending').length;
  const errorCount = integrations.filter(i => i.syncStatus === 'Error').length;

  const roleLabel: Partial<Record<UserRole, string>> = {
    'CRM Admin': 'Full Access',
    'Head of Digital Media': 'View & Manage',
    'Management': 'View Only',
    'Digital Marketing': 'View Only',
  };

  return (
    <AppLayout currentPath="/integrations">
      {/* Toasts */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in p-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Integrations</h1>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-sm text-muted-foreground">Connect your platforms and manage third-party integrations</p>
              {roleLabel[currentUser.role] && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${perms.canConfigure ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}>
                  {roleLabel[currentUser.role]}
                </span>
              )}
            </div>
          </div>
          {perms.canAdd && (
            <button onClick={() => setShowAddModal(true)} className="btn-primary text-xs gap-1.5 flex items-center">
              <Icon name="PlusIcon" size={15} />
              Add Integration
            </button>
          )}
        </div>

        {/* Permission notice for view-only users */}
        {!perms.canConfigure && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-blue-50 border border-blue-200">
            <Icon name="InformationCircleIcon" size={16} className="text-blue-600 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-blue-700">
              You have <strong>view-only</strong> access to this module. Contact a CRM Admin to configure or manage integrations.
            </p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Integrations', value: integrations.length.toString(), icon: 'LinkIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Connected', value: connectedCount.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Pending Setup', value: pendingCount.toString(), icon: 'ClockIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Sync Errors', value: errorCount.toString(), icon: 'ExclamationTriangleIcon', color: errorCount > 0 ? 'bg-red-50 border-red-200 text-red-700' : 'bg-gray-50 border-gray-200 text-gray-600' },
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

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${filterCategory === cat ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="relative ml-auto">
            <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search integrations..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-52"
            />
          </div>
        </div>

        {/* Integration Cards — 3 columns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Column: 1Tech Academy */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-border">
              <div className="w-6 h-6 rounded bg-yellow-500 flex items-center justify-center">
                <span className="text-white text-xs font-bold">1T</span>
              </div>
              <h2 className="font-semibold text-sm text-foreground">1Tech Academy</h2>
              <span className="ml-auto text-xs text-muted-foreground">{integrations.filter(i => i.category === '1Tech Academy').length} apps</span>
            </div>
            {filtered.filter(i => i.category === '1Tech Academy').length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-4 text-center">No integrations in this category</p>
            ) : (
              filtered.filter(i => i.category === '1Tech Academy').map(integration => (
                <IntegrationCard key={integration.id} integration={integration} perms={perms} onToggle={toggleStatus} onConfig={openConfig} onDelete={setDeleteTarget} onSync={simulateSync} />
              ))
            )}
          </div>

          {/* Column: Qwikkie */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-border">
              <div className="w-6 h-6 rounded bg-purple-600 flex items-center justify-center">
                <span className="text-white text-xs font-bold">Q</span>
              </div>
              <h2 className="font-semibold text-sm text-foreground">Qwikkie</h2>
              <span className="ml-auto text-xs text-muted-foreground">{integrations.filter(i => i.category === 'Qwikkie').length} apps</span>
            </div>
            {filtered.filter(i => i.category === 'Qwikkie').length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-4 text-center">No integrations in this category</p>
            ) : (
              filtered.filter(i => i.category === 'Qwikkie').map(integration => (
                <IntegrationCard key={integration.id} integration={integration} perms={perms} onToggle={toggleStatus} onConfig={openConfig} onDelete={setDeleteTarget} onSync={simulateSync} />
              ))
            )}
          </div>

          {/* Column: Other / Custom */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-border">
              <div className="w-6 h-6 rounded bg-gray-500 flex items-center justify-center">
                <Icon name="PlusIcon" size={12} className="text-white" />
              </div>
              <h2 className="font-semibold text-sm text-foreground">Other & Custom</h2>
              <span className="ml-auto text-xs text-muted-foreground">{integrations.filter(i => i.category !== '1Tech Academy' && i.category !== 'Qwikkie').length} apps</span>
            </div>
            {filtered.filter(i => i.category !== '1Tech Academy' && i.category !== 'Qwikkie').length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-4 text-center">No integrations yet</p>
            ) : (
              filtered.filter(i => i.category !== '1Tech Academy' && i.category !== 'Qwikkie').map(integration => (
                <IntegrationCard key={integration.id} integration={integration} perms={perms} onToggle={toggleStatus} onConfig={openConfig} onDelete={setDeleteTarget} onSync={simulateSync} />
              ))
            )}
            {perms.canAdd && (
              <button
                onClick={() => setShowAddModal(true)}
                className="w-full flex items-center justify-center gap-2 py-4 border-2 border-dashed border-border rounded-xl text-sm text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
              >
                <Icon name="PlusIcon" size={16} />
                Add Custom Integration
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Add Integration Modal */}
      {showAddModal && perms.canAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">Add New Integration</h2>
              <button onClick={() => { setShowAddModal(false); setAddErrors({}); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <form onSubmit={handleAddIntegration} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Integration Name *</label>
                <input value={addForm.name} onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Slack, Mailchimp, Custom CRM"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${addErrors.name ? 'border-red-400' : 'border-border'}`} />
                {addErrors.name && <p className="text-xs text-red-600 mt-1">{addErrors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Description *</label>
                <textarea value={addForm.description} onChange={e => setAddForm(f => ({ ...f, description: e.target.value }))} rows={3} placeholder="Describe what this integration does..."
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none ${addErrors.description ? 'border-red-400' : 'border-border'}`} />
                {addErrors.description && <p className="text-xs text-red-600 mt-1">{addErrors.description}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Category</label>
                <select value={addForm.category} onChange={e => setAddForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  <option value="1Tech Academy">1Tech Academy</option>
                  <option value="Qwikkie">Qwikkie</option>
                  <option value="Messaging">Messaging</option>
                  <option value="Analytics">Analytics</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Website URL</label>
                <input value={addForm.url} onChange={e => setAddForm(f => ({ ...f, url: e.target.value }))} placeholder="https://example.com"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">API Key / Token</label>
                <input type="password" value={addForm.apiKey} onChange={e => setAddForm(f => ({ ...f, apiKey: e.target.value }))} placeholder="Paste your API key here"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                <p className="text-xs text-muted-foreground mt-1">Optional — you can configure this later in settings.</p>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowAddModal(false); setAddErrors({}); }} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" className="flex-1 btn-primary text-sm">Add Integration</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Config Modal */}
      {configModal && perms.canConfigure && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">Configure — {configModal.integration.name}</h2>
              <button onClick={() => setConfigModal(null)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Website / Endpoint URL</label>
                <input value={configModal.url} onChange={e => setConfigModal(c => c ? { ...c, url: e.target.value } : c)} placeholder="https://example.com/api"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">API Key / Token</label>
                <input type="password" value={configModal.apiKey} onChange={e => setConfigModal(c => c ? { ...c, apiKey: e.target.value } : c)} placeholder="Paste your API key"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setConfigModal(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={saveConfig} className="flex-1 btn-primary text-sm">Save Settings</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Remove Integration</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to remove <strong>{deleteTarget.name}</strong>?</p>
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

function IntegrationCard({ integration, perms, onToggle, onConfig, onDelete, onSync }: {
  integration: Integration;
  perms: { canView: boolean; canConfigure: boolean; canAdd: boolean; canDelete: boolean; canToggle: boolean };
  onToggle: (i: Integration) => void;
  onConfig: (i: Integration) => void;
  onDelete: (i: Integration) => void;
  onSync: (i: Integration) => void;
}) {
  return (
    <div className="card border border-border p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${integration.bgColor}`}>
          <Icon name={integration.icon as Parameters<typeof Icon>[0]['name']} size={20} className={integration.color} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-sm text-foreground truncate">{integration.name}</h3>
            {integration.isCustom && (
              <span className="px-1.5 py-0.5 rounded text-xs bg-indigo-100 text-indigo-700 font-medium">Custom</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{integration.description}</p>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <div className={`w-1.5 h-1.5 rounded-full ${statusDot[integration.status]}`} />
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusColors[integration.status]}`}>{integration.status}</span>
            {integration.connectedAt && (
              <span className="text-xs text-muted-foreground">since {integration.connectedAt}</span>
            )}
          </div>
          {/* Sync status */}
          {integration.syncStatus && integration.status === 'Connected' && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <span className={`text-xs font-medium ${syncColors[integration.syncStatus]}`}>
                {integration.syncStatus === 'Syncing' ? '⟳ Syncing...' : integration.syncStatus === 'Synced' ? '✓ Synced' : integration.syncStatus === 'Error' ? '✕ Sync Error' : '— Idle'}
              </span>
              {integration.lastSync && integration.syncStatus !== 'Syncing' && (
                <span className="text-xs text-muted-foreground">· {integration.lastSync}</span>
              )}
            </div>
          )}
          {integration.errorMsg && (
            <p className="text-xs text-red-600 mt-1">{integration.errorMsg}</p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border">
        {perms.canToggle ? (
          <button
            onClick={() => onToggle(integration)}
            className={`flex-1 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors ${integration.status === 'Connected' ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-green-50 text-green-700 hover:bg-green-100'}`}
          >
            {integration.status === 'Connected' ? 'Disconnect' : 'Connect'}
          </button>
        ) : (
          <div className={`flex-1 text-xs font-medium px-3 py-1.5 rounded-lg text-center ${statusColors[integration.status]}`}>
            {integration.status}
          </div>
        )}
        {perms.canConfigure && (
          <>
            <button onClick={() => onConfig(integration)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title="Configure">
              <Icon name="Cog6ToothIcon" size={15} />
            </button>
            {integration.status === 'Connected' && (
              <button onClick={() => onSync(integration)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title="Sync now">
                <Icon name="ArrowPathIcon" size={15} />
              </button>
            )}
          </>
        )}
        {integration.url && (
          <a href={integration.url} target="_blank" rel="noopener noreferrer"
            className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground" title="Open website">
            <Icon name="ArrowTopRightOnSquareIcon" size={15} />
          </a>
        )}
        {integration.isCustom && perms.canDelete && (
          <button onClick={() => onDelete(integration)} className="p-1.5 rounded-lg hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600" title="Remove">
            <Icon name="TrashIcon" size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
