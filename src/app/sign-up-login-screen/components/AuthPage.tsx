'use client';
import React, { useEffect } from 'react';
import LoginForm from './LoginForm';
import AppLogo from '@/components/ui/AppLogo';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

const modules = [
  { icon: 'TicketIcon', label: 'Customer Support Desk', desc: 'Multi-channel ticketing with SLA tracking' },
  { icon: 'EnvelopeIcon', label: 'Campaign Management', desc: 'Email marketing with performance analytics' },
  { icon: 'BuildingOfficeIcon', label: 'Vendor Pipeline', desc: 'Prospect to active vendor lifecycle' },
  { icon: 'ChartBarIcon', label: 'Business Analytics', desc: 'Real-time dashboards and reporting' },
];

export default function AuthPage() {
  useEffect(() => {
    // Reset the in-memory user so a stale account never shows after returning to sign-in
    crmStore.setCurrentUser({
      name: '',
      role: 'Customer Support',
      initials: '',
      email: '',
    });
  }, []);

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left brand panel */}
      <div className="hidden lg:flex lg:w-[480px] xl:w-[520px] flex-col bg-primary relative overflow-hidden flex-shrink-0">
        {/* Background pattern */}
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-0 w-96 h-96 rounded-full bg-white -translate-x-1/2 -translate-y-1/2" />
          <div className="absolute bottom-0 right-0 w-80 h-80 rounded-full bg-white translate-x-1/3 translate-y-1/3" />
        </div>

        <div className="relative flex flex-col h-full px-10 py-10">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <AppLogo size={28} />
            </div>
            <div>
              <span className="text-white font-bold text-lg tracking-tight">1Techlink</span>
              <p className="text-blue-200 text-xs">CRM Platform</p>
            </div>
          </div>

          {/* Hero copy */}
          <div className="mt-16 mb-10">
            <h2 className="text-3xl font-bold text-white leading-tight">
              One platform.<br />Every operation.
            </h2>
            <p className="text-blue-200 mt-3 text-sm leading-relaxed">
              1TECHLINK&apos;s unified CRM connects marketing, support, vendor management, and analytics into one connected ecosystem.
            </p>
          </div>

          {/* Module list */}
          <div className="space-y-4 flex-1">
            {modules.map((m) => (
              <div key={`mod-${m.label}`} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon name={m.icon as Parameters<typeof Icon>[0]['name']} size={16} className="text-white" />
                </div>
                <div>
                  <p className="text-white text-sm font-semibold">{m.label}</p>
                  <p className="text-blue-200 text-xs mt-0.5">{m.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-auto pt-8 border-t border-white/20">
            <p className="text-blue-200 text-xs">
              © 2026 1TECHLINK Ltd. · Lagos, Nigeria
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 overflow-y-auto">
        {/* Mobile logo */}
        <div className="lg:hidden flex items-center gap-2 mb-8">
          <AppLogo size={36} />
          <span className="font-bold text-lg text-foreground">1Techlink CRM</span>
        </div>

        <div className="w-full max-w-md">
          {/* Header */}
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold text-foreground">Welcome back</h1>
            <p className="text-sm text-muted-foreground mt-1">Sign in to your account to continue</p>
          </div>

          <LoginForm />
        </div>
      </div>
    </div>
  );
}