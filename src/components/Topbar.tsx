'use client';
import React, { useState, useEffect, useRef } from 'react';

import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { useAuth } from '@/contexts/AuthContext';
import { fetchUserPresence, setUserPresence, subscribeToUserPresence } from '@/lib/supabase/crmService';

interface TopbarProps {
  onMenuClick: () => void;
  onCollapseClick: () => void;
  sidebarCollapsed: boolean;
}

const notifColors: Record<string, string> = {
  urgent: 'text-red-600',
  warning: 'text-amber-600',
  info: 'text-blue-600',
  success: 'text-green-600',
};

const notifIcons: Record<string, string> = {
  urgent: 'ExclamationCircleIcon',
  warning: 'ExclamationTriangleIcon',
  info: 'InformationCircleIcon',
  success: 'CheckCircleIcon',
};

// Searchable items across all modules
const searchIndex = [
  { label: 'Dashboard', href: '/crm-dashboard', category: 'Navigation', icon: 'HomeIcon' },
  { label: 'Contacts', href: '/contacts', category: 'Navigation', icon: 'UsersIcon' },
  { label: 'Vendor Management', href: '/vendor-management', category: 'Navigation', icon: 'BuildingOfficeIcon' },
  { label: 'Campaigns', href: '/campaigns', category: 'Navigation', icon: 'EnvelopeIcon' },
  { label: 'Agent Performance', href: '/agent-performance', category: 'Navigation', icon: 'UserGroupIcon' },
  { label: 'Activity Log', href: '/activity-log', category: 'Navigation', icon: 'ClockIcon' },
  { label: 'Campaign Performance', href: '/campaign-performance', category: 'Navigation', icon: 'ChartBarIcon' },
  { label: 'Support Desk', href: '/customer-support-desk', category: 'Navigation', icon: 'TicketIcon' },
  { label: 'Analytics', href: '/analytics', category: 'Navigation', icon: 'ChartBarIcon' },
  { label: 'Social Media', href: '/social-media', category: 'Navigation', icon: 'ShareIcon' },
  { label: 'Automation', href: '/automation', category: 'Navigation', icon: 'BoltIcon' },
  { label: 'Live Chat', href: '/live-chat', category: 'Navigation', icon: 'ChatBubbleLeftRightIcon' },
  { label: 'PageSense', href: '/pagesense', category: 'Navigation', icon: 'CursorArrowRaysIcon' },
  // Contacts
  { label: 'Adaeze Okonkwo', href: '/contacts', category: 'Contact', icon: 'UserIcon' },
  { label: 'Emeka Obi', href: '/contacts', category: 'Contact', icon: 'UserIcon' },
  { label: 'Fatima Bello', href: '/contacts', category: 'Contact', icon: 'UserIcon' },
  { label: 'Chukwudi Nwosu', href: '/contacts', category: 'Contact', icon: 'UserIcon' },
  // Vendors
  { label: 'TechBridge Solutions', href: '/vendor-management', category: 'Vendor', icon: 'BuildingOfficeIcon' },
  { label: 'DataPro Analytics', href: '/vendor-management', category: 'Vendor', icon: 'BuildingOfficeIcon' },
  { label: 'CloudNet Nigeria', href: '/vendor-management', category: 'Vendor', icon: 'BuildingOfficeIcon' },
  { label: 'SwiftPay Technologies', href: '/vendor-management', category: 'Vendor', icon: 'BuildingOfficeIcon' },
  // Campaigns
  { label: 'Aug Newsletter', href: '/campaigns', category: 'Campaign', icon: 'EnvelopeIcon' },
  { label: 'Student Onboarding', href: '/campaigns', category: 'Campaign', icon: 'EnvelopeIcon' },
  { label: 'Vendor Welcome', href: '/campaigns', category: 'Campaign', icon: 'EnvelopeIcon' },
  { label: 'Qwikkie Promo', href: '/campaigns', category: 'Campaign', icon: 'EnvelopeIcon' },
];

export default function Topbar({ onMenuClick, onCollapseClick, sidebarCollapsed }: TopbarProps) {
  const router = useRouter();
  const { signOut } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchVal, setSearchVal] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifications, setNotifications] = useState(crmStore.notifications);
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [agentStatus, setAgentStatusState] = useState<'Online' | 'Busy' | 'Offline'>('Online');
  const searchRef = useRef<HTMLDivElement>(null);

  // Persist + broadcast status so it stays synchronized across devices and modules
  function setAgentStatus(next: 'Online' | 'Busy' | 'Offline') {
    setAgentStatusState(next);
    if (currentUser.id) {
      // Remember that the user chose this status themselves (disables auto-offline on inactivity)
      try {
        window.localStorage.setItem(`crm_manual_status:${currentUser.id}`, next);
      } catch {
        // ignore
      }
      setUserPresence(currentUser.id, next, 'manual');
    }
  }

  // Load own status and keep it in sync in real time (other devices / modules)
  useEffect(() => {
    const uid = currentUser.id;
    if (!uid) return;
    let cancelled = false;
    const sync = async () => {
      const rows = await fetchUserPresence();
      if (cancelled) return;
      const mine = rows.find(r => r.user_id === uid);
      if (mine) {
        setAgentStatusState(mine.status);
      } else {
        // First sign-in: record the default status
        setUserPresence(uid, 'Online');
      }
    };
    sync();
    const unsub = subscribeToUserPresence(() => { sync(); });
    // Note: the status is intentionally NOT reset to Offline on page unload/refresh/navigation.
    // It only becomes Offline when the user picks Offline, signs out, or goes idle without a chosen status.
    return () => { cancelled = true; unsub(); };
  }, [currentUser.id]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => {
      setNotifications([...crmStore.notifications]);
      setCurrentUser({ ...crmStore.currentUser });
    });
    return unsub;
  }, []);

  const unread = notifications.filter((n) => !n.read).length;

  // Brand identity badge for brand-locked support agents
  const brandBadge = (() => {
    if (currentUser.role === 'Customer Support 1Tech Academy')
      return { label: '1Tech Academy', text: 'text-purple-600' };
    if (currentUser.role === 'Customer Support Qwikkie')
      return { label: 'Qwikkie', text: 'text-orange-600' };
    return null;
  })();

  const searchResults = searchVal.trim().length >= 1
    ? searchIndex.filter((item) =>
        // Activity Log module is not available to CRM Admin
        !(currentUser.role === 'CRM Admin' && item.href === '/activity-log') && (
        item.label.toLowerCase().includes(searchVal.toLowerCase()) ||
        item.category.toLowerCase().includes(searchVal.toLowerCase()))
      ).slice(0, 8)
    : [];

  function handleSearchSelect(href: string) {
    setSearchVal('');
    setSearchOpen(false);
    router.push(href);
  }

  function handleMarkRead(id: string) {
    crmStore.markNotificationRead(id);
  }

  function handleMarkAllRead() {
    crmStore.markAllNotificationsRead();
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!pwForm.current.trim()) errors.current = 'Current password is required';
    if (!pwForm.newPw.trim()) errors.newPw = 'New password is required';
    else if (pwForm.newPw.length < 8) errors.newPw = 'Password must be at least 8 characters';
    if (pwForm.newPw !== pwForm.confirm) errors.confirm = 'Passwords do not match';
    if (Object.keys(errors).length > 0) { setPwErrors(errors); return; }
    setPwErrors({});
    setPwSaving(true);
    try {
      const { createClient: createSupabase } = await import('@/lib/supabase/client');
      const supabase = createSupabase();
      // Re-authenticate first to verify current password
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: currentUser.email,
        password: pwForm.current,
      });
      if (signInError) {
        setPwErrors({ current: 'Current password is incorrect' });
        setPwSaving(false);
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: pwForm.newPw });
      if (updateError) {
        setPwErrors({ newPw: updateError.message });
        setPwSaving(false);
        return;
      }
      // Clear temp password flag in profile
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase.from('user_profiles').update({ is_temp_password: false }).eq('id', user.id);
      }
      setPwSuccess(true);
      setPwForm({ current: '', newPw: '', confirm: '' });
      setTimeout(() => {
        setPwSuccess(false);
        setShowChangePassword(false);
      }, 2000);
    } catch (err: any) {
      setPwErrors({ newPw: err?.message || 'Failed to update password' });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <>
    <header className="h-16 bg-card border-b border-border flex items-center gap-3 px-4 lg:px-6 flex-shrink-0 z-30">
      {/* Mobile menu */}
      <button onClick={onMenuClick} className="btn-ghost p-2 lg:hidden">
        <Icon name="Bars3Icon" size={20} />
      </button>

      {/* Desktop collapse */}
      <button onClick={onCollapseClick} className="btn-ghost p-2 hidden lg:flex" title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        <Icon name={sidebarCollapsed ? 'ChevronRightIcon' : 'ChevronLeftIcon'} size={18} />
      </button>

      {/* Search */}
      <div className="flex-1 max-w-md relative" ref={searchRef}>
        <Icon name="MagnifyingGlassIcon" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground z-10" />
        <input
          type="text"
          placeholder="Search tickets, contacts, campaigns…"
          value={searchVal}
          onChange={(e) => { setSearchVal(e.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setSearchVal(''); setSearchOpen(false); }
            if (e.key === 'Enter' && searchResults.length > 0) handleSearchSelect(searchResults[0].href);
          }}
          className="w-full pl-9 pr-3 py-2 text-sm bg-muted border border-transparent rounded-lg focus:outline-none focus:ring-2 focus:ring-ring focus:bg-card transition-colors placeholder:text-muted-foreground"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-mono hidden sm:block">⌘K</span>

        {/* Search dropdown */}
        {searchOpen && searchVal.trim().length >= 1 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-xl shadow-modal z-50 overflow-hidden">
            {searchResults.length === 0 ? (
              <div className="px-4 py-3 text-sm text-muted-foreground">No results for &quot;{searchVal}&quot;</div>
            ) : (
              <div className="divide-y divide-border">
                {searchResults.map((item, idx) => (
                  <button
                    key={`sr-${idx}`}
                    onMouseDown={() => handleSearchSelect(item.href)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors text-left"
                  >
                    <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                      <Icon name={item.icon as Parameters<typeof Icon>[0]['name']} size={14} className="text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">{item.label}</p>
                      <p className="text-xs text-muted-foreground">{item.category}</p>
                    </div>
                    <Icon name="ArrowRightIcon" size={12} className="text-muted-foreground flex-shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 ml-auto">
        {/* Module quick links - removed Support and Analytics links */}

        {/* Avatar — dynamic user */}
        <div className="relative flex items-center gap-2 pl-2 ml-1 border-l border-border">
          {/* Status indicator — shown for every account type (Customer Support markup unchanged) */}
          {!!currentUser.id && (
            <div className="relative hidden sm:block">
              <select
                value={agentStatus}
                onChange={e => setAgentStatus(e.target.value as 'Online' | 'Busy' | 'Offline')}
                className={`text-xs font-semibold pl-5 pr-2 py-1 rounded-full border-0 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary appearance-none ${
                  agentStatus === 'Online' ? 'bg-green-100 text-green-700' :
                  agentStatus === 'Busy'? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'
                }`}
              >
                <option value="Online">Online</option>
                <option value="Busy">Busy</option>
                <option value="Offline">Offline</option>
              </select>
              <span className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full pointer-events-none ${
                agentStatus === 'Online' ? 'bg-green-500' :
                agentStatus === 'Busy'? 'bg-amber-500' : 'bg-gray-400'
              }`} />
            </div>
          )}
          <button
            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
          >
            <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
              <span className="text-white text-xs font-bold">{currentUser.initials}</span>
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-foreground leading-none">{currentUser.name}</p>
              <p className="text-xs text-muted-foreground">{currentUser.role}</p>
              {brandBadge && (
                <p className={`text-[10px] font-bold uppercase tracking-wide mt-0.5 ${brandBadge.text}`}>{brandBadge.label} Brand</p>
              )}
            </div>
            <Icon name="ChevronDownIcon" size={12} className="text-muted-foreground hidden sm:block" />
          </button>

          {profileMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-2 w-52 card shadow-modal z-50 fade-in overflow-hidden">
                <div className="px-4 py-3 border-b border-border">
                  <p className="text-sm font-semibold text-foreground truncate">{currentUser.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{currentUser.email}</p>
                  {!!currentUser.id && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className={`w-2 h-2 rounded-full ${
                        agentStatus === 'Online' ? 'bg-green-500' :
                        agentStatus === 'Busy'? 'bg-amber-500' : 'bg-gray-400'
                      }`} />
                      <span className={`text-xs font-medium ${
                        agentStatus === 'Online' ? 'text-green-700' :
                        agentStatus === 'Busy'? 'text-amber-700' : 'text-gray-500'
                      }`}>{agentStatus}</span>
                    </div>
                  )}
                </div>
                <div className="py-1">
                  {!!currentUser.id && (
                    <div className="px-4 py-2 border-b border-border">
                      <p className="text-xs font-semibold text-muted-foreground mb-1.5">Set Status</p>
                      <div className="flex gap-1.5">
                        {(['Online', 'Busy', 'Offline'] as const).map(s => (
                          <button
                            key={s}
                            onClick={() => { setAgentStatus(s); }}
                            className={`flex-1 text-xs font-medium py-1 rounded-lg transition-colors ${
                              agentStatus === s
                                ? s === 'Online' ? 'bg-green-500 text-white' : s === 'Busy' ? 'bg-amber-500 text-white' : 'bg-gray-500 text-white' :'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button
                    onClick={() => { setProfileMenuOpen(false); setShowChangePassword(true); setPwErrors({}); setPwSuccess(false); }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors text-left"
                  >
                    <Icon name="KeyIcon" size={15} className="text-muted-foreground" />
                    Change Password
                  </button>
                  <button
                    onClick={async () => {
                      setProfileMenuOpen(false);
                      try {
                        await signOut();
                      } catch {
                        router.push('/sign-up-login-screen');
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors text-left"
                  >
                    <Icon name="ArrowRightOnRectangleIcon" size={15} />
                    Sign Out
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>

    {/* ─── CHANGE PASSWORD MODAL ─── */}
    {showChangePassword && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/30">
        <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-lg font-bold text-foreground">Change Password</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Update your account password</p>
            </div>
            <button onClick={() => setShowChangePassword(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
              <Icon name="XMarkIcon" size={18} />
            </button>
          </div>

          {pwSuccess ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center">
                <Icon name="CheckCircleIcon" size={28} className="text-green-600" />
              </div>
              <p className="text-sm font-semibold text-foreground">Password updated successfully!</p>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Current Password *</label>
                <input
                  type="password"
                  value={pwForm.current}
                  onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))}
                  placeholder="Enter current password"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${pwErrors.current ? 'border-red-400' : 'border-border'}`}
                />
                {pwErrors.current && <p className="text-xs text-red-600 mt-1">{pwErrors.current}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">New Password *</label>
                <input
                  type="password"
                  value={pwForm.newPw}
                  onChange={e => setPwForm(f => ({ ...f, newPw: e.target.value }))}
                  placeholder="Min. 8 characters"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${pwErrors.newPw ? 'border-red-400' : 'border-border'}`}
                />
                {pwErrors.newPw && <p className="text-xs text-red-600 mt-1">{pwErrors.newPw}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Confirm New Password *</label>
                <input
                  type="password"
                  value={pwForm.confirm}
                  onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))}
                  placeholder="Re-enter new password"
                  className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${pwErrors.confirm ? 'border-red-400' : 'border-border'}`}
                />
                {pwErrors.confirm && <p className="text-xs text-red-600 mt-1">{pwErrors.confirm}</p>}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowChangePassword(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" disabled={pwSaving} className="flex-1 btn-primary text-sm">
                  {pwSaving ? (
                    <><Icon name="ArrowPathIcon" size={14} className="animate-spin" /> Updating...</>
                  ) : (
                    <><Icon name="KeyIcon" size={14} /> Update Password</>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    )}
    </>
  );
}