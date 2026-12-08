'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppLogo from '@/components/ui/AppLogo';
import Icon from '@/components/ui/AppIcon';
import { crmStore, CurrentUser, ROLE_ALLOWED_ROUTES, UserRole } from '@/lib/crmStore';

import { useAuth } from '@/contexts/AuthContext';

interface NavItem {
  label: string;
  icon: string;
  href: string;
  badge?: number;
  badgeVariant?: 'danger' | 'warning' | 'info';
  dropdown?: { label: string; href: string }[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
  onlyRoles?: UserRole[];   // if set, group only renders for these roles
  excludeRoles?: UserRole[]; // if set, group is hidden for these roles
}

// Full nav definition — filtered per role via ROLE_ALLOWED_ROUTES
const allNavGroups: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', icon: 'HomeIcon', href: '/crm-dashboard' },
      { label: 'Management Centre', icon: 'BuildingOffice2Icon', href: '/management-dashboard' },
    ],
  },
  {
    label: 'Marketing',
    excludeRoles: ['Head of Customer Support', 'Social Media Manager'],
    items: [
      { label: 'Audience', icon: 'UsersIcon', href: '/audience' },
      { label: 'Automation', icon: 'BoltIcon', href: '/automation' },
      { label: 'Campaign Performance', icon: 'ChartBarIcon', href: '/campaign-performance' },
      { label: 'Campaigns', icon: 'EnvelopeIcon', href: '/campaigns' },
      { label: 'Content', icon: 'PencilSquareIcon', href: '/content' },
      { label: 'Forms', icon: 'DocumentTextIcon', href: '/forms' },
      { label: 'Integrations', icon: 'LinkIcon', href: '/integrations' },
      { label: 'Landing Pages', icon: 'GlobeAltIcon', href: '/landing-pages' },
      { label: 'PageSense', icon: 'CursorArrowRaysIcon', href: '/pagesense' },
      { label: 'Social Media', icon: 'ShareIcon', href: '/social-media' },
      { label: 'Engagement Monitoring', icon: 'ChatBubbleOvalLeftEllipsisIcon', href: '/engagement-monitoring' },
      { label: 'Reports', icon: 'DocumentChartBarIcon', href: '/reports' },
      { label: 'Website', icon: 'ComputerDesktopIcon', href: '/website' },
    ],
  },
  {
    label: 'Sales & Vendors',
    excludeRoles: ['Head of Customer Support'],
    items: [
      { label: 'Contacts', icon: 'IdentificationIcon', href: '/contacts-module' },
      { label: 'Vendor Management', icon: 'BuildingOfficeIcon', href: '/vendor-management' },
    ],
  },
  {
    label: 'Projects & Surveys',
    excludeRoles: ['CRM Admin'],
    items: [
      { label: 'Projects', icon: 'RectangleStackIcon', href: '/projects' },
      { label: 'Surveys', icon: 'ClipboardDocumentListIcon', href: '/surveys' },
    ],
  },
  {
    label: 'Support',
    excludeRoles: ['Head of Customer Support'],
    items: [
      { label: 'Admin Ticket Queue', icon: 'InboxArrowDownIcon', href: '/admin-ticket-queue' },
      { label: 'Live Chat', icon: 'ChatBubbleLeftRightIcon', href: '/live-chat' },
      { label: 'Support Desk', icon: 'TicketIcon', href: '/customer-support-desk' },
    ],
  },
  {
    label: 'Management',
    excludeRoles: ['System Admin', 'Head of Customer Support'],
    items: [
      { label: 'Account Management', icon: 'UserGroupIcon', href: '/contacts', dropdown: [
        { label: 'User', href: '/contacts?tab=contacts' },
        { label: 'User Management', href: '/contacts?tab=user-management' },
      ]},
      { label: 'Activity Log', icon: 'ClockIcon', href: '/activity-log' },
      { label: 'Agent Performance', icon: 'UserGroupIcon', href: '/agent-performance' },
      { label: 'Analytics', icon: 'ChartBarIcon', href: '/analytics' },
    ],
  },
  {
    label: 'System Admin',
    onlyRoles: ['System Admin'],
    items: [
      { label: 'Dashboard', icon: 'HomeIcon', href: '/system-admin-dashboard' },
      { label: 'Account Management', icon: 'UserGroupIcon', href: '/contacts', dropdown: [
        { label: 'Users', href: '/contacts?tab=contacts' },
        { label: 'User Management', href: '/contacts?tab=user-management' },
      ]},
      { label: 'User Log', icon: 'ClipboardDocumentListIcon', href: '/system-admin-user-log' },
    ],
  },
  {
    label: 'Head of Support',
    onlyRoles: ['Head of Customer Support'],
    items: [
      { label: 'Support Dashboard', icon: 'HomeIcon', href: '/head-of-support-dashboard' },
    ],
  },
  {
    label: 'Customer Support',
    onlyRoles: ['Head of Customer Support'],
    items: [
      { label: 'Contacts', icon: 'IdentificationIcon', href: '/contacts-module' },
      { label: 'Vendor Management', icon: 'BuildingOfficeIcon', href: '/vendor-management' },
      { label: 'Admin Ticket Queue', icon: 'InboxArrowDownIcon', href: '/admin-ticket-queue' },
      { label: 'Live Chat', icon: 'ChatBubbleLeftRightIcon', href: '/live-chat' },
      { label: 'Support Desk', icon: 'TicketIcon', href: '/customer-support-desk' },
      { label: 'Activity Log', icon: 'ClockIcon', href: '/activity-log' },
      { label: 'Agent Performance', icon: 'UserGroupIcon', href: '/agent-performance' },
      { label: 'Analytics', icon: 'ChartBarIcon', href: '/analytics' },
    ],
  },
  {
    label: 'Social Media',
    onlyRoles: ['Social Media Manager'],
    items: [
      { label: 'Campaigns', icon: 'EnvelopeIcon', href: '/campaigns' },
      { label: 'Forms', icon: 'DocumentTextIcon', href: '/forms' },
      { label: 'Landing Pages', icon: 'GlobeAltIcon', href: '/landing-pages' },
      { label: 'PageSense', icon: 'CursorArrowRaysIcon', href: '/pagesense' },
      { label: 'Social Media', icon: 'ShareIcon', href: '/social-media' },
      { label: 'Engagement Monitoring', icon: 'ChatBubbleOvalLeftEllipsisIcon', href: '/engagement-monitoring' },
      { label: 'Analytics', icon: 'ChartBarIcon', href: '/analytics' },
      { label: 'Reports', icon: 'DocumentChartBarIcon', href: '/reports' },
    ],
  },
];

const badgeColors = {
  danger: 'bg-red-100 text-red-700',
  warning: 'bg-amber-100 text-amber-700',
  info: 'bg-blue-100 text-blue-700',
};

function DropdownNavItem({ item, isActive, currentPath }: { item: NavItem; isActive: boolean; currentPath: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div
        className={`nav-item cursor-pointer ${isActive ? 'nav-item-active' : ''}`}
      >
        <Icon name={item.icon as Parameters<typeof Icon>[0]['name']} size={18} className="flex-shrink-0" />
        <span className="flex-1 truncate">{item.label}</span>
        <Icon name="ChevronDownIcon" size={14} className={`flex-shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </div>
      {open && (
        <div className="absolute top-full left-0 mt-1 w-full bg-card border border-border rounded-lg shadow-lg z-50 py-1">
          {item.dropdown?.map((sub) => {
            const subActive = currentPath === sub.href;
            return (
              <Link
                key={sub.href}
                href={sub.href}
                className={`flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors ${subActive ? 'text-primary font-medium bg-muted' : 'text-foreground'}`}
              >
                {sub.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onMobileClose: () => void;
  currentPath: string;
}

export default function Sidebar({ collapsed, mobileOpen, onMobileClose, currentPath }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`
          hidden lg:flex flex-col bg-card border-r border-border sidebar-transition overflow-hidden flex-shrink-0
          ${collapsed ? 'w-16' : 'w-60'}
        `}
      >
        <SidebarContent collapsed={collapsed} currentPath={currentPath} />
      </aside>

      {/* Mobile sidebar */}
      <aside
        className={`
          fixed left-0 top-0 h-full w-60 bg-card border-r border-border z-50 flex flex-col
          lg:hidden sidebar-transition
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <AppLogo size={32} />
            <span className="font-semibold text-sm text-foreground">1Techlink</span>
          </div>
          <button onClick={onMobileClose} className="btn-ghost p-1.5">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>
        <SidebarContent collapsed={false} currentPath={currentPath} />
      </aside>
    </>
  );
}

function getRoleDisplayLabel(role: UserRole, bdmAccount?: string): string {
  if (role === 'BDM_Academy') return 'BDM — Academy';
  if (role === 'BDM_Qwikkie') return 'BDM — Qwikkie';
  if (role === 'BDM_Support') return 'BDM Support';
  if (role === 'BDM' && bdmAccount === 'Academy') return 'BDM — Academy';
  if (role === 'BDM' && bdmAccount === 'Qwikkie') return 'BDM — Qwikkie';
  return role;
}

function getRoleBadgeColor(role: UserRole): string {
  switch (role) {
    case 'CRM Admin': return 'bg-purple-100 text-purple-700';
    case 'Customer Support': return 'bg-blue-100 text-blue-700';
    case 'BDM': case'BDM_Academy': case'BDM_Qwikkie': return 'bg-green-100 text-green-700';
    case 'BDM_Support': return 'bg-teal-100 text-teal-700';
    case 'Head of Digital Media': return 'bg-rose-100 text-rose-700';
    case 'Management': return 'bg-indigo-100 text-indigo-700';
    case 'System Admin': return 'bg-red-100 text-red-700';
    case 'Head of Customer Support': return 'bg-cyan-100 text-cyan-700';
    case 'Customer Support 1Tech Academy': return 'bg-purple-100 text-purple-700';
    case 'Customer Support Qwikkie': return 'bg-orange-100 text-orange-700';
    case 'Social Media Manager': return 'bg-pink-100 text-pink-700';
    default: return 'bg-amber-100 text-amber-700';
  }
}

function SidebarContent({ collapsed, currentPath }: { collapsed: boolean; currentPath: string }) {
  const [currentUser, setCurrentUser] = useState<CurrentUser>(crmStore.currentUser);
  const router = useRouter();
  const { signOut } = useAuth();

  useEffect(() => {
    setCurrentUser({ ...crmStore.currentUser });

    const unsub = crmStore.subscribe(() => {
      setCurrentUser({ ...crmStore.currentUser });
    });
    return unsub;
  }, []);

  const role = currentUser.role;
  // BDM_Academy and BDM_Qwikkie use BDM routes; BDM_Support uses its own direct routes
  const routeRole: UserRole = (role === 'BDM_Academy' || role === 'BDM_Qwikkie') ? 'BDM' : role;
  const allowedRoutes = ROLE_ALLOWED_ROUTES[routeRole] || ROLE_ALLOWED_ROUTES['CRM Admin'];

  const filteredGroups = allNavGroups
    .filter((group) => {
      if (group.onlyRoles && !group.onlyRoles.includes(role)) return false;
      if (group.excludeRoles && group.excludeRoles.includes(role)) return false;
      return true;
    })
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowedRoutes.includes(item.href)),
    }))
    .filter((group) => group.items.length > 0);

  const roleDisplayLabel = getRoleDisplayLabel(role, currentUser.bdmAccount);
  const roleBadgeColor = getRoleBadgeColor(role);

  // BDM dashboard title based on account
  const workspaceTitle = (role === 'BDM_Academy' || (role === 'BDM' && currentUser.bdmAccount === 'Academy'))
    ? '1Tech Academy'
    : (role === 'BDM_Qwikkie' || (role === 'BDM' && currentUser.bdmAccount === 'Qwikkie'))
    ? 'Qwikkie'
    : role === 'Customer Support 1Tech Academy'
    ? '1Tech Academy Support'
    : role === 'Customer Support Qwikkie'
    ? 'Qwikkie Support'
    :'1TECHLINK Ltd.';

  return (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className={`flex items-center gap-2.5 p-4 border-b border-border flex-shrink-0 ${collapsed ? 'justify-center px-2' : ''}`}>
        <AppLogo size={32} />
        {!collapsed && (
          <div>
            <span className="font-bold text-sm text-foreground tracking-tight">1Techlink</span>
            <p className="text-xs text-muted-foreground leading-none mt-0.5">CRM Platform</p>
          </div>
        )}
      </div>

      {/* Workspace */}
      {!collapsed && (
        <div className="mx-3 mt-3 mb-1 px-3 py-2 rounded-lg bg-muted flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-primary flex items-center justify-center flex-shrink-0">
            <span className="text-white text-xs font-bold">1T</span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground truncate">{workspaceTitle}</p>
            <p className="text-xs text-muted-foreground">Lagos, Nigeria</p>
          </div>
        </div>
      )}

      {/* Role badge */}
      {!collapsed && (
        <div className="mx-3 mt-1 mb-1">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${roleBadgeColor}`}>
            <Icon name="ShieldCheckIcon" size={10} />
            {roleDisplayLabel}
          </span>
        </div>
      )}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        {filteredGroups.map((group) => (
          <div key={`group-${group.label}`} className="mb-2">
            {!collapsed && (
              <p className="section-label">{group.label}</p>
            )}
            {group.items.map((item) => {
              const isActive = currentPath === item.href || (item.href === '/crm-dashboard' && currentPath === '/');
              if (item.dropdown && !collapsed) {
                return (
                  <DropdownNavItem
                    key={`nav-${item.label}`}
                    item={item}
                    isActive={isActive}
                    currentPath={currentPath}
                  />
                );
              }

              return (
                <Link
                  key={`nav-${item.label}`}
                  href={item.href}
                  className={`nav-item ${isActive ? 'nav-item-active' : ''} ${collapsed ? 'justify-center px-2' : ''}`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon name={item.icon as Parameters<typeof Icon>[0]['name']} size={18} className="flex-shrink-0" />
                  {!collapsed && (
                    <>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span className={`badge ${badgeColors[item.badgeVariant || 'info']} text-xs`}>
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                  {collapsed && item.badge && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom */}
      <div className="border-t border-border p-3 space-y-1 flex-shrink-0">
        <button
          onClick={async () => {
            try {
              await signOut();
            } catch {
              // fallback: direct redirect
              router.push('/sign-up-login-screen');
            }
          }}
          className={`nav-item w-full ${collapsed ? 'justify-center px-2' : ''}`}
          title={collapsed ? 'Logout' : undefined}
        >
          <Icon name="ArrowRightOnRectangleIcon" size={18} className="flex-shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
        <div className={`flex items-center gap-2.5 px-3 py-2 ${collapsed ? 'justify-center px-2' : ''}`}>
          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
            <span className="text-white text-xs font-bold">{currentUser.initials}</span>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground truncate">{currentUser.name}</p>
              <p className="text-xs text-muted-foreground">{roleDisplayLabel}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}