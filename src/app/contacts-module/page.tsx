'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';

import { crmStore, ROLE_CONTACT_DELETE, ROLE_CONTACT_CONVERT, ACADEMY_COURSES } from '@/lib/crmStore';
import {
  fetchContacts, upsertContact, deleteContact, subscribeToContacts, ContactRow,
} from '@/lib/supabase/crmService';
import { createClient } from '@/lib/supabase/client';

type ContactType = 'Lead' | 'Prospect' | 'Student';
type ContactStatus = 'Active' | 'Inactive' | 'Pending';

interface Contact {
  id: string;
  contact_number?: string | null;
  name: string;
  email: string;
  phone: string;
  type: ContactType;
  status: ContactStatus;
  course?: string;
  source?: string;
  notes?: string;
  addedBy: string;
  addedByRole?: string | null;
  convertedByName?: string | null;
  convertedAt?: string | null;
  contactedByName?: string | null;
  contactedAt?: string | null;
  createdAt: string;
  brand: string;
}

interface Toast { id: number; msg: string; type: 'success' | 'error' }

const COURSES = ACADEMY_COURSES;

const SOURCES = ['Website', 'Social Media', 'Referral', 'Campaign', 'Walk-in', 'Event', 'Direct'];

const statusColors: Record<ContactStatus, string> = {
  Active: 'bg-green-100 text-green-700',
  Inactive: 'bg-gray-100 text-gray-600',
  Pending: 'bg-amber-100 text-amber-700',
};

const typeColors: Record<ContactType, string> = {
  Lead: 'bg-blue-100 text-blue-700',
  Prospect: 'bg-purple-100 text-purple-700',
  Student: 'bg-green-100 text-green-700',
};

const typeIcons: Record<ContactType, string> = {
  Lead: 'UserIcon',
  Prospect: 'UserCircleIcon',
  Student: 'AcademicCapIcon',
};

// Conversion map: what each type can be converted to
const CONVERSION_MAP: Record<ContactType, ContactType | null> = {
  Lead: 'Prospect',
  Prospect: 'Student',
  Student: null,
};

function mapRowToContact(row: ContactRow): Contact {
  return {
    id: row.id,
    contact_number: row.contact_number,
    name: row.full_name,
    email: row.email,
    phone: row.phone || '',
    type: (row.contact_type as ContactType) || 'Lead',
    status: (row.status as ContactStatus) || 'Active',
    course: row.app_context || '',
    source: row.source || 'Website',
    notes: row.notes || '',
    addedBy: '',
    addedByRole: row.added_by_role || null,
    convertedByName: row.converted_by_name || null,
    convertedAt: row.converted_at ? row.converted_at.split('T')[0] : null,
    contactedByName: row.contacted_by_name || null,
    contactedAt: row.contacted_at ? row.contacted_at.split('T')[0] : null,
    createdAt: row.created_at ? row.created_at.split('T')[0] : '',
    brand: row.brand || '1Tech Academy',
  };
}

export default function ContactsModulePage() {
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [openSections, setOpenSections] = useState<Record<ContactType, boolean>>({
    Lead: true,
    Prospect: false,
    Student: false,
  });
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [modalType, setModalType] = useState<ContactType>('Student');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    type: 'Student' as ContactType,
    status: 'Active' as ContactStatus,
    course: '',
    source: 'Website',
    notes: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Conversion confirm modal
  const [convertTarget, setConvertTarget] = useState<Contact | null>(null);
  const [convertToType, setConvertToType] = useState<ContactType | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  const role = currentUser.role;
  const canAddStudent = role === 'CRM Admin' || role === 'BDM' || role === 'BDM_Academy' || role === 'BDM_Qwikkie' || role === 'BDM_Support' || role === 'Customer Support';
  const canView = canAddStudent || role === 'Digital Marketing' || role === 'Management' || role === 'Head of Customer Support';
  const canDelete = (ROLE_CONTACT_DELETE[role] ?? false) && role !== 'Head of Customer Support';
  const canConvert = ROLE_CONTACT_CONVERT[role] ?? false;

  // Determine brand filter based on role
  const getBrandFilter = () => {
    if (role === 'BDM_Qwikkie' || (role === 'BDM' && currentUser.bdmAccount === 'Qwikkie')) return 'Qwikkie';
    if (role === 'BDM_Academy' || (role === 'BDM' && currentUser.bdmAccount === 'Academy')) return '1Tech Academy';
    if (role === 'BDM_Support') return '1Tech Academy'; // BDM Support sees Academy contacts
    if (role === 'Customer Support' || role === 'Head of Customer Support') return '1Tech Academy'; // Support has no Qwikkie contacts
    return undefined; // Admin/others see all
  };

  const loadContacts = useCallback(async () => {
    setLoading(true);
    const brandFilter = getBrandFilter();
    // Customer Support accounts: remove any Qwikkie contacts that were created
    if (role === 'Customer Support' || role === 'Head of Customer Support') {
      try {
        await createClient().from('contacts').delete().eq('brand', 'Qwikkie');
      } catch {
        // ignore cleanup errors
      }
    }
    const rows = await fetchContacts(brandFilter ? { brand: brandFilter } : undefined);
    setContacts(rows.map(mapRowToContact));
    setLoading(false);
  }, [role, currentUser.bdmAccount]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  // Real-time subscription
  useEffect(() => {
    const unsub = subscribeToContacts(() => {
      loadContacts();
    });
    return unsub;
  }, [loadContacts]);

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  }

  function toggleSection(type: ContactType) {
    setOpenSections(s => ({ ...s, [type]: !s[type] }));
  }

  function openAddModal(type: ContactType) {
    setModalType(type);
    setEditingContact(null);
    setForm({ name: '', email: '', phone: '', type, status: 'Active', course: '', source: 'Website', notes: '' });
    setFormErrors({});
    setShowModal(true);
  }

  function openEditModal(contact: Contact) {
    setEditingContact(contact);
    setModalType(contact.type);
    setForm({
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      type: contact.type,
      status: contact.status,
      course: contact.course || '',
      source: contact.source || 'Website',
      notes: contact.notes || '',
    });
    setFormErrors({});
    setShowModal(true);
  }

  function validateForm() {
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = 'Name is required';
    if (!form.email.trim()) errors.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Invalid email address';
    if (!form.phone.trim()) errors.phone = 'Phone number is required';
    return errors;
  }

  // Determine brand for new contact
  function getContactBrand(): string {
    if (role === 'BDM_Qwikkie' || (role === 'BDM' && currentUser.bdmAccount === 'Qwikkie')) return 'Qwikkie';
    return '1Tech Academy';
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) { setFormErrors(errors); return; }
    setFormErrors({});
    setSaving(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (editingContact) {
        // Edit mode — upsert with existing contact_number
        const result = await upsertContact({
          contact_number: editingContact.contact_number || undefined,
          full_name: form.name,
          email: form.email,
          phone: form.phone,
          contact_type: form.type,
          status: form.status,
          app_context: form.course,
          source: form.source,
          notes: form.notes,
          brand: editingContact.brand,
          created_by: user?.id || undefined,
        });
        if (result) {
          addToast(`"${form.name}" updated successfully`);
          crmStore.addActivity({
            type: 'contact',
            message: `Contact "${form.name}" updated`,
            actor: currentUser.name,
            time: 'just now',
            icon: 'PencilSquareIcon',
            color: 'text-blue-500',
            bg: 'bg-blue-50',
            brand: editingContact.brand as any,
          });
          await loadContacts();
        } else {
          addToast('Failed to update contact', 'error');
        }
      } else {
        // Add mode
        const brand = getContactBrand();
        const result = await upsertContact({
          full_name: form.name,
          email: form.email,
          phone: form.phone,
          contact_type: form.type,
          status: form.status,
          app_context: form.course,
          source: form.source,
          notes: form.notes,
          brand,
          created_by: user?.id || undefined,
          added_by_role: currentUser.role,
        });
        if (result) {
          addToast(`"${form.name}" added as ${form.type} successfully`);
          crmStore.addActivity({
            type: 'contact',
            message: `New ${form.type.toLowerCase()} "${form.name}" added to ${brand} contacts`,
            actor: currentUser.name,
            time: 'just now',
            icon: 'UserPlusIcon',
            color: 'text-purple-500',
            bg: 'bg-purple-50',
            brand: brand as any,
          });
          setOpenSections(s => ({ ...s, [form.type]: true }));
          await loadContacts();
        } else {
          addToast('Failed to add contact', 'error');
        }
      }
      setShowModal(false);
      setEditingContact(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!canDelete) {
      addToast('You do not have permission to remove contacts', 'error');
      return;
    }
    const contact = contacts.find(c => c.id === id);
    const success = await deleteContact(id);
    if (success) {
      addToast(contact ? `"${contact.name}" removed` : 'Contact removed', 'error');
      await loadContacts();
    } else {
      addToast('Failed to remove contact', 'error');
    }
  }

  async function initiateConversion(contact: Contact) {
    const nextType = CONVERSION_MAP[contact.type];
    if (!nextType) return;
    setConvertTarget(contact);
    setConvertToType(nextType);
  }

  async function confirmConversion() {
    if (!convertTarget || !convertToType) return;
    const result = await upsertContact({
      contact_number: convertTarget.contact_number || undefined,
      full_name: convertTarget.name,
      email: convertTarget.email,
      phone: convertTarget.phone,
      contact_type: convertToType,
      status: convertTarget.status,
      app_context: convertTarget.course,
      source: convertTarget.source,
      notes: convertTarget.notes,
      brand: convertTarget.brand,
    });
    if (result) {
      addToast(`"${convertTarget.name}" converted from ${convertTarget.type} to ${convertToType}`);
      crmStore.addActivity({
        type: 'contact',
        message: `"${convertTarget.name}" converted from ${convertTarget.type} to ${convertToType}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'ArrowRightCircleIcon',
        color: 'text-green-500',
        bg: 'bg-green-50',
        brand: convertTarget.brand as any,
      });
      setOpenSections(s => ({ ...s, [convertToType]: true }));
      await loadContacts();
    }
    setConvertTarget(null);
    setConvertToType(null);
  }

  const searchLower = search.toLowerCase();
  const filteredContacts = contacts.filter(c =>
    c.name.toLowerCase().includes(searchLower) ||
    c.email.toLowerCase().includes(searchLower) ||
    (c.course || '').toLowerCase().includes(searchLower)
  );

  const byType = (type: ContactType) => filteredContacts.filter(c => c.type === type);

  const sectionConfig: { type: ContactType; label: string; description: string; color: string; headerColor: string }[] = [
    { type: 'Lead', label: 'Leads', description: 'Potential contacts who have shown initial interest', color: 'border-blue-200', headerColor: 'bg-blue-50 border-blue-200' },
    { type: 'Prospect', label: 'Prospects', description: 'Qualified leads actively considering enrollment', color: 'border-purple-200', headerColor: 'bg-purple-50 border-purple-200' },
    { type: 'Student', label: 'Students', description: 'Enrolled and active students at 1Tech Academy', color: 'border-green-200', headerColor: 'bg-green-50 border-green-200' },
  ];

  if (!canView) {
    return (
      <AppLayout currentPath="/contacts-module">
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
            <Icon name="ShieldExclamationIcon" size={32} className="text-red-600" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Access Restricted</h2>
          <p className="text-sm text-muted-foreground text-center max-w-sm">
            The Contacts module is not accessible for your role. Please contact your system administrator.
          </p>
        </div>
      </AppLayout>
    );
  }

  const brandLabel = getContactBrand();

  return (
    <AppLayout currentPath="/contacts-module">
      {/* Toasts */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-7 h-7 rounded-lg bg-purple-600 flex items-center justify-center">
                <span className="text-white text-xs font-bold">1T</span>
              </div>
              <span className="text-xs font-semibold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full">{brandLabel}</span>
            </div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Contacts</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage leads, prospects and students for {brandLabel}</p>
          </div>
          {canAddStudent && (
            <div className="flex items-center gap-2">
              <button onClick={() => openAddModal('Lead')} className="btn-secondary text-xs gap-1.5">
                <Icon name="UserPlusIcon" size={15} />
                Add Lead
              </button>
              <button onClick={() => openAddModal('Prospect')} className="btn-secondary text-xs gap-1.5">
                <Icon name="UserCircleIcon" size={15} />
                Add Prospect
              </button>
              <button onClick={() => openAddModal('Student')} className="btn-primary text-xs gap-1.5">
                <Icon name="AcademicCapIcon" size={15} />
                Add Student
              </button>
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          {sectionConfig.map(s => {
            const count = contacts.filter(c => c.type === s.type).length;
            const active = contacts.filter(c => c.type === s.type && c.status === 'Active').length;
            return (
              <div key={s.type} className={`card border ${s.color} p-4`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${typeColors[s.type]}`}>
                    <Icon name={typeIcons[s.type] as Parameters<typeof Icon>[0]['name']} size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{s.label}</p>
                    <p className="text-xl font-bold text-foreground">{count}</p>
                    <p className="text-xs text-muted-foreground">{active} active</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search contacts by name, email or course..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 pr-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-full"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Icon name="ArrowPathIcon" size={24} className="animate-spin text-primary" />
            <span className="ml-2 text-sm text-muted-foreground">Loading contacts...</span>
          </div>
        ) : (
          /* Accordion Sections */
          <div className="space-y-4">
            {sectionConfig.map(s => {
              const items = byType(s.type);
              const isOpen = openSections[s.type];
              const nextType = CONVERSION_MAP[s.type];
              return (
                <div key={s.type} className={`border rounded-xl overflow-hidden ${s.color}`}>
                  {/* Section Header */}
                  <div
                    onClick={() => toggleSection(s.type)}
                    className={`w-full flex items-center justify-between px-5 py-4 ${s.headerColor} border-b transition-colors hover:opacity-90 cursor-pointer`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${typeColors[s.type]}`}>
                        <Icon name={typeIcons[s.type] as Parameters<typeof Icon>[0]['name']} size={16} />
                      </div>
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-foreground">{s.label}</span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${typeColors[s.type]}`}>{items.length}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{s.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {canAddStudent && (
                        <button
                          onClick={e => { e.stopPropagation(); openAddModal(s.type); }}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
                        >
                          <Icon name="PlusIcon" size={13} />
                          Add {s.type === 'Student' ? 'Student' : s.type}
                        </button>
                      )}
                      <Icon
                        name="ChevronDownIcon"
                        size={16}
                        className={`text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </div>
                  </div>

                  {/* Section Content */}
                  {isOpen && (
                    <div className="bg-card">
                      {items.length === 0 ? (
                        <div className="px-5 py-8 text-center">
                          <div className={`w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center ${typeColors[s.type]}`}>
                            <Icon name={typeIcons[s.type] as Parameters<typeof Icon>[0]['name']} size={22} />
                          </div>
                          <p className="text-sm font-medium text-foreground">No {s.label} yet</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {canAddStudent ? `Click "Add ${s.type}" to add the first ${s.type.toLowerCase()}.` : `No ${s.label.toLowerCase()} have been added yet.`}
                          </p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-border bg-muted/30">
                                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Name</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Email</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Phone</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Source</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Added By</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {items.map(c => {
                                // BDM Support cannot contact/convert contacts they added — only authorized BDM can
                                const addedByBDMSupport = c.addedByRole === 'BDM_Support';
                                const isBDMSupport = role === 'BDM_Support';
                                // BDM Support cannot convert at all; BDM/BDM_Qwikkie/BDM_Academy can convert any contact
                                const canConvertThis = canConvert && !isBDMSupport;
                                // BDM Support cannot edit contacts added by others (only their own)
                                const canEditThis = canAddStudent;
                                return (
                                <tr key={c.id} className="hover:bg-muted/20 transition-colors">
                                  <td className="px-5 py-3">
                                    <div className="flex items-center gap-2.5">
                                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${typeColors[s.type]}`}>
                                        {c.name.charAt(0)}
                                      </div>
                                      <div>
                                        <p className="font-medium text-foreground">{c.name}</p>
                                        {c.notes && <p className="text-xs text-muted-foreground truncate max-w-[140px]">{c.notes}</p>}
                                        {c.convertedByName && (
                                          <p className="text-xs text-green-600 mt-0.5">Converted by {c.convertedByName}</p>
                                        )}
                                        {c.contactedByName && !c.convertedByName && (
                                          <p className="text-xs text-blue-600 mt-0.5">Contacted by {c.contactedByName}</p>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 text-muted-foreground">{c.email}</td>
                                  <td className="px-4 py-3 text-muted-foreground">{c.phone}</td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs">{c.course || '—'}</td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs">{c.source || '—'}</td>
                                  <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[c.status]}`}>
                                      {c.status}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    {c.addedByRole ? (
                                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                        c.addedByRole === 'BDM_Support' ? 'bg-amber-100 text-amber-700' :
                                        c.addedByRole === 'CRM Admin'? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
                                      }`}>
                                        {c.addedByRole === 'BDM_Support' ? 'BDM Support' :
                                         c.addedByRole === 'CRM Admin'? 'Admin' : c.addedByRole.replace('_', ' ')}
                                      </span>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs">{c.createdAt}</td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1">
                                      {canConvertThis && nextType && (
                                        <button
                                          onClick={() => initiateConversion(c)}
                                          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                                          title={`Convert to ${nextType}`}
                                        >
                                          <Icon name="ArrowRightCircleIcon" size={13} />
                                          → {nextType}
                                        </button>
                                      )}
                                      {/* BDM Support: show disabled convert button with tooltip */}
                                      {isBDMSupport && nextType && (
                                        <span
                                          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-400 cursor-not-allowed"
                                          title="Only authorized BDM can convert contacts"
                                        >
                                          <Icon name="LockClosedIcon" size={13} />
                                          Convert
                                        </span>
                                      )}
                                      {canEditThis && (
                                        <button
                                          onClick={() => openEditModal(c)}
                                          className="p-1.5 rounded-md hover:bg-blue-50 text-blue-500 transition-colors"
                                          title="Edit contact"
                                        >
                                          <Icon name="PencilSquareIcon" size={14} />
                                        </button>
                                      )}
                                      {canDelete && (
                                        <button
                                          onClick={() => handleDelete(c.id)}
                                          className="p-1.5 rounded-md hover:bg-red-50 text-red-500 transition-colors"
                                          title="Remove contact"
                                        >
                                          <Icon name="TrashIcon" size={14} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Contact Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-foreground">{editingContact ? `Edit ${form.type}` : `Add ${form.type}`}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{brandLabel} · {editingContact ? `Editing as ${currentUser.name}` : `Adding as ${currentUser.name}`}</p>
              </div>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={18} />
              </button>
            </div>

            {/* Type selector */}
            <div className="flex gap-2 mb-5">
              {(['Lead', 'Prospect', 'Student'] as ContactType[]).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm(f => ({ ...f, type: t }))}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    form.type === t
                      ? t === 'Lead' ? 'bg-blue-600 text-white border-blue-600'
                        : t === 'Prospect'? 'bg-purple-600 text-white border-purple-600' : 'bg-green-600 text-white border-green-600' :'border-border text-muted-foreground hover:border-primary'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Full Name *</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Chidinma Eze"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.name ? 'border-red-400' : 'border-border'}`}
                />
                {formErrors.name && <p className="text-xs text-red-600 mt-1">{formErrors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Email Address *</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="contact@example.com"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.email ? 'border-red-400' : 'border-border'}`}
                />
                {formErrors.email && <p className="text-xs text-red-600 mt-1">{formErrors.email}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Phone Number *</label>
                <input
                  value={form.phone}
                  onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="+234 800 000 0000"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${formErrors.phone ? 'border-red-400' : 'border-border'}`}
                />
                {formErrors.phone && <p className="text-xs text-red-600 mt-1">{formErrors.phone}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Course of Interest</label>
                <select
                  value={form.course}
                  onChange={e => setForm(f => ({ ...f, course: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Select a course...</option>
                  {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Source</label>
                  <select
                    value={form.source}
                    onChange={e => setForm(f => ({ ...f, source: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as ContactStatus }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="Active">Active</option>
                    <option value="Pending">Pending</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Any additional notes..."
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary text-sm">
                  {saving ? (
                    <><Icon name="ArrowPathIcon" size={14} className="animate-spin" /> Saving...</>
                  ) : editingContact ? (
                    <><Icon name="PencilSquareIcon" size={14} /> Update {form.type}</>
                  ) : (
                    <><Icon name="UserPlusIcon" size={14} /> Add {form.type}</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Conversion Confirm Modal */}
      {convertTarget && convertToType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                <Icon name="ArrowRightCircleIcon" size={20} className="text-blue-600" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">Convert Contact</h2>
                <p className="text-xs text-muted-foreground">{brandLabel}</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-2">
              Convert <strong className="text-foreground">{convertTarget.name}</strong> from{' '}
              <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${typeColors[convertTarget.type]}`}>{convertTarget.type}</span>
              {' '}to{' '}
              <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${typeColors[convertToType]}`}>{convertToType}</span>?
            </p>
            <p className="text-xs text-muted-foreground mb-5">All existing details will be preserved. This action can be undone by deleting and re-adding the contact.</p>
            <div className="flex gap-3">
              <button onClick={() => { setConvertTarget(null); setConvertToType(null); }} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={confirmConversion} className="flex-1 btn-primary text-sm flex items-center justify-center gap-1.5">
                <Icon name="ArrowRightCircleIcon" size={14} />
                Convert to {convertToType}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
