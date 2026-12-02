'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { fetchContacts, fetchVendors, ContactRow, VendorRow } from '@/lib/supabase/crmService';

export default function BDMSupportDashboard() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const d = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    setDateStr(d.toLocaleDateString('en-GB', options));
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [contactData, vendorData] = await Promise.all([
      fetchContacts({ brand: '1Tech Academy' }),
      fetchVendors(),
    ]);
    setContacts(contactData);
    setVendors(vendorData);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const totalContacts = contacts.length;
  const activeContacts = contacts.filter(c => c.status === 'Active').length;
  const totalVendors = vendors.length;
  const activeVendors = vendors.filter(v => v.stage === 'Active').length;

  const recentContacts = contacts.slice(0, 5);

  const typeColors: Record<string, string> = {
    Lead: 'bg-blue-100 text-blue-700',
    Prospect: 'bg-purple-100 text-purple-700',
    Student: 'bg-green-100 text-green-700',
  };

  return (
    <div className="space-y-6 fade-in">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Welcome back, {currentUser.name} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {dateStr} · BDM Support Dashboard · 1Tech Academy
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-teal-50 border-teal-200">
            <Icon name="ShieldCheckIcon" size={14} className="text-teal-600" />
            <span className="text-xs font-medium text-teal-700">BDM Support</span>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="UsersIcon" size={20} className="text-blue-500" />
            <span className="text-2xl font-bold text-foreground">{loading ? '—' : totalContacts}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Total Contacts</p>
          <p className="text-xs text-muted-foreground mt-0.5">1Tech Academy pipeline</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="UserGroupIcon" size={20} className="text-green-500" />
            <span className="text-2xl font-bold text-foreground">{loading ? '—' : activeContacts}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Active Contacts</p>
          <p className="text-xs text-muted-foreground mt-0.5">Engaged recently</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="BuildingOfficeIcon" size={20} className="text-amber-500" />
            <span className="text-2xl font-bold text-foreground">{loading ? '—' : totalVendors}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Total Vendors</p>
          <p className="text-xs text-muted-foreground mt-0.5">Across all stages</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="CheckBadgeIcon" size={20} className="text-green-600" />
            <span className="text-2xl font-bold text-foreground">{loading ? '—' : activeVendors}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Active Vendors</p>
          <p className="text-xs text-muted-foreground mt-0.5">SLA signed</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Contacts */}
        <div className="xl:col-span-2 bg-card rounded-xl border border-border overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Recent Contacts — 1Tech Academy</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Latest contacts in the pipeline</p>
            </div>
            <Link href="/contacts-module" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
              View All
              <Icon name="ArrowRightIcon" size={12} />
            </Link>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading contacts...</div>
          ) : recentContacts.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No contacts yet. Add contacts from the Contacts module.</div>
          ) : (
            <div className="divide-y divide-border">
              {recentContacts.map((contact) => (
                <Link
                  key={contact.id}
                  href="/contacts-module"
                  className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40 transition-colors group"
                >
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-primary">
                      {contact.full_name.charAt(0)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{contact.full_name}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${typeColors[contact.contact_type] || 'bg-gray-100 text-gray-600'}`}>
                        {contact.contact_type}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{contact.email} · {contact.source || 'Direct'}</p>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${contact.status === 'Active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                    {contact.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Quick Links */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">Quick Actions</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Your available modules</p>
          </div>
          <div className="p-4 space-y-2">
            {[
              { label: 'Contacts', href: '/contacts-module', icon: 'IdentificationIcon', color: 'text-blue-500', bg: 'bg-blue-50', desc: 'View & manage contacts' },
              { label: 'Vendor Management', href: '/vendor-management', icon: 'BuildingOfficeIcon', color: 'text-amber-500', bg: 'bg-amber-50', desc: 'View vendor pipeline' },
            ].map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors group"
              >
                <div className={`w-9 h-9 rounded-lg ${item.bg} flex items-center justify-center flex-shrink-0`}>
                  <Icon name={item.icon as Parameters<typeof Icon>[0]['name']} size={18} className={item.color} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
                <Icon name="ChevronRightIcon" size={14} className="text-muted-foreground group-hover:text-primary flex-shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
