'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

interface BDMContact { id: string; name: string; company: string; lastContact: string; type: string; status: string }
interface BDMActivity { id: string; message: string; time: string; icon: string; color: string; bg: string }

// Academy-specific contact history
const academyContactHistory: BDMContact[] = [];

// Qwikkie-specific contact history
const qwikkieContactHistory: BDMContact[] = [];

const vendorPipelineSummary = [
  { stage: 'Prospect', count: 0, color: 'bg-slate-400', textColor: 'text-slate-600' },
  { stage: 'Lead', count: 0, color: 'bg-sky-500', textColor: 'text-sky-700' },
  { stage: 'Qualified', count: 0, color: 'bg-blue-500', textColor: 'text-blue-700' },
  { stage: 'Onboarding', count: 0, color: 'bg-amber-500', textColor: 'text-amber-700' },
  { stage: 'Active', count: 0, color: 'bg-green-500', textColor: 'text-green-700' },
];

// Academy-specific activities
const academyActivities: BDMActivity[] = [];

// Qwikkie-specific activities
const qwikkieActivities: BDMActivity[] = [];

const contactTypeColors: Record<string, string> = {
  Lead: 'bg-blue-100 text-blue-700',
  Prospect: 'bg-amber-100 text-amber-700',
  Client: 'bg-green-100 text-green-700',
};

export default function BDMDashboard() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [vendorStages, setVendorStages] = useState(crmStore.vendorStages);

  useEffect(() => {
    const d = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    setDateStr(d.toLocaleDateString('en-GB', options));
    const unsub = crmStore.subscribe(() => {
      setCurrentUser({ ...crmStore.currentUser });
      setVendorStages([...crmStore.vendorStages]);
    });
    return unsub;
  }, []);

  // Determine which BDM account this is
  const isQwikkie = currentUser.role === 'BDM_Qwikkie' || currentUser.bdmAccount === 'Qwikkie';
  const isAcademy = currentUser.role === 'BDM_Academy' || currentUser.bdmAccount === 'Academy' || (!isQwikkie);

  const accountLabel = isQwikkie ? 'BDM — Qwikkie' : 'BDM — Academy';
  const accountBrand = isQwikkie ? 'Qwikkie' : '1Tech Academy';
  const contactHistory = isQwikkie ? qwikkieContactHistory : academyContactHistory;
  const bdmActivities = isQwikkie ? qwikkieActivities : academyActivities;

  const totalVendors = vendorStages.reduce((sum, s) => sum + s.count, 0);

  return (
    <div className="space-y-6 fade-in">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Welcome back, {currentUser.name} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {dateStr} · Business Development Dashboard · {accountBrand}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${isQwikkie ? 'bg-orange-50 border-orange-200' : 'bg-indigo-50 border-indigo-200'}`}>
            <Icon name="BriefcaseIcon" size={14} className={isQwikkie ? 'text-orange-600' : 'text-indigo-600'} />
            <span className={`text-xs font-medium ${isQwikkie ? 'text-orange-700' : 'text-indigo-700'}`}>{accountLabel}</span>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="UsersIcon" size={20} className="text-blue-500" />
            <span className="text-2xl font-bold text-foreground">{contactHistory.length}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Total Contacts</p>
          <p className="text-xs text-muted-foreground mt-0.5">{accountBrand} pipeline</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="BuildingOfficeIcon" size={20} className="text-green-500" />
            <span className="text-2xl font-bold text-foreground">{totalVendors}</span>
          </div>
          <p className="text-sm font-semibold text-foreground">Total Vendors</p>
          <p className="text-xs text-muted-foreground mt-0.5">Across all stages</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="CheckBadgeIcon" size={20} className="text-green-600" />
            <span className="text-2xl font-bold text-foreground">
              {vendorStages.find(s => s.label === 'Active Vendor')?.count || 2}
            </span>
          </div>
          <p className="text-sm font-semibold text-foreground">Active Vendors</p>
          <p className="text-xs text-muted-foreground mt-0.5">SLA signed</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <Icon name="UserGroupIcon" size={20} className="text-amber-500" />
            <span className="text-2xl font-bold text-foreground">
              {contactHistory.filter(c => c.status === 'Active').length}
            </span>
          </div>
          <p className="text-sm font-semibold text-foreground">Active Contacts</p>
          <p className="text-xs text-muted-foreground mt-0.5">Engaged recently</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Contact History Summary */}
        <div className="xl:col-span-2 bg-card rounded-xl border border-border overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Contact History — {accountBrand}</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Your assigned contacts for this account</p>
            </div>
            <Link href="/contacts-module" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
              View All Contacts
              <Icon name="ArrowRightIcon" size={12} />
            </Link>
          </div>
          <div className="divide-y divide-border">
            {contactHistory.map((contact) => (
              <Link
                key={contact.id}
                href="/contacts-module"
                className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40 transition-colors group"
              >
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-xs font-bold text-primary">
                    {contact.name.split(' ').map(n => n[0]).join('')}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">{contact.name}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${contactTypeColors[contact.type] || 'bg-gray-100 text-gray-600'}`}>
                      {contact.type}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{contact.company} · Last contact: {contact.lastContact}</p>
                </div>
                <Icon name="ChevronRightIcon" size={14} className="text-muted-foreground group-hover:text-primary flex-shrink-0" />
              </Link>
            ))}
          </div>
        </div>

        {/* Recent Activities */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">Recent Activities — {accountBrand}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Your latest actions for this account</p>
          </div>
          <div className="divide-y divide-border">
            {bdmActivities.map((act) => (
              <div key={act.id} className="flex items-start gap-3 px-5 py-3">
                <div className={`w-7 h-7 rounded-full ${act.bg} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                  <Icon name={act.icon as Parameters<typeof Icon>[0]['name']} size={14} className={act.color} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-foreground leading-snug">{act.message}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{act.time}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Vendor Pipeline Summary */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Vendor Pipeline — {accountBrand}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Current vendor distribution across stages</p>
          </div>
          <Link href="/vendor-management" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
            Manage Vendors
            <Icon name="ArrowRightIcon" size={12} />
          </Link>
        </div>
        <div className="p-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {vendorPipelineSummary.map((stage) => {
              const storeStage = vendorStages.find(s => s.label === stage.stage || (s.label === 'Active Vendor' && stage.stage === 'Active'));
              const count = storeStage?.count ?? stage.count;
              return (
                <Link
                  key={stage.stage}
                  href="/vendor-management"
                  className="rounded-xl border border-border p-4 text-center hover:shadow-md transition-all group"
                >
                  <div className={`w-10 h-10 rounded-full ${stage.color} flex items-center justify-center mx-auto mb-2`}>
                    <span className="text-white text-sm font-bold">{count}</span>
                  </div>
                  <p className={`text-xs font-semibold ${stage.textColor}`}>{stage.stage}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
