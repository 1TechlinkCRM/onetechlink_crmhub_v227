'use client';
// Central in-memory store for CRM data — shared across modules for live dashboard updates

export type UserRole = 'CRM Admin' | 'Customer Support' | 'Customer Support 1Tech Academy' | 'Customer Support Qwikkie' | 'BDM' | 'BDM_Academy' | 'BDM_Qwikkie' | 'BDM_Support' | 'Digital Marketing' | 'Head of Digital Media' | 'Management' | 'System Admin' | 'Head of Customer Support' | 'Social Media Manager';

// Roles locked to exactly one brand team
export type BrandSupportRole = 'Customer Support 1Tech Academy' | 'Customer Support Qwikkie';

export const BRAND_SUPPORT_ROLES: BrandSupportRole[] = ['Customer Support 1Tech Academy', 'Customer Support Qwikkie'];

// Brand each role is locked to (brand-specific roles only; empty = unrestricted)
export const ROLE_FIXED_BRAND: Partial<Record<UserRole, string>> = {
  'Customer Support 1Tech Academy': '1Tech Academy',
  'Customer Support Qwikkie': 'Qwikkie',
};

// The brand the current signed-in user is locked to, if any
export function userFixedBrand(role: UserRole): string | undefined {
  return ROLE_FIXED_BRAND[role];
}

// 1Tech Academy courses with durations
export const ACADEMY_COURSES = [
  'CertNexus Certified Data Science Practitioner (10 days)',
  'Microsoft Power BI (6 days)',
  'Artificial Intelligence & Machine Learning (10 days)',
  'Certified AI Practitioner (10 days)',
  'AWS Certified Solutions Architect Associate (6 days)',
  'AWS Practitioner Essentials (2 days)',
  'Microsoft Azure Fundamentals (4 days)',
  'Microsoft Azure AI Fundamentals (2 days)',
  'CompTIA Security+ Certification Training (10 days)',
  'CompTIA CySA+ Cybersecurity Analyst (10 days)',
  'Backend Development (8 days)',
  'Frontend Development (8 days)',
  'Blockchain Technology (10 days)',
];

export const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];

export interface CRMActivity {
  id: string;
  type: 'ticket' | 'campaign' | 'vendor' | 'contact' | 'survey' | 'project';
  message: string;
  actor: string;
  time: string;
  timestamp: number;
  icon: string;
  color: string;
  bg: string;
  brand?: '1Tech Academy' | 'Qwikkie';
  userId?: string;
  department?: string;
}

export interface CRMMetrics {
  openTickets: number;
  csatScore: number;
  campaignOpenRate: number;
  activeLeads: number;
  slaBreachRisk: number;
  avgResolutionTime: string;
  vendorPipelineTotal: number;
  activeProjects: number;
}

export interface VendorStage {
  id: string;
  label: string;
  count: number;
  color: string;
  pct: number;
}

export interface CurrentUser {
  id?: string;
  name: string;
  role: UserRole;
  initials: string;
  email: string;
  bdmAccount?: 'Academy' | 'Qwikkie';
  department?: string;
  // Brand this user's support work is locked to (brand-specific support roles only)
  brand?: string;
}

// BDM user name mapping
export const BDM_USER_NAMES: Record<string, string> = {
  'Academy': 'BDM — Academy',
  'Qwikkie': 'BDM — Qwikkie',
};

// ─── ROLE-BASED ACCESS CONTROL ────────────────────────────────────────────────
// Admin: full access
// Customer Support: Live Chat, Support Desk, Social Media, Vendor Management (view-only)
// Business Development Manager (BDM): Dashboard, Survey, Vendor Management, Contacts, Agent Performance, Activity Log
// BDM Support: Dashboard, Contacts, Vendor Management only (no Activity Log, no Surveys)
// Digital Marketing (Social Media Handler): All marketing section modules — Dashboard, Campaign, Campaign Performance, Social Media, Automation, Audience, Forms, Landing Pages, Website, Content, Survey, PageSense, Activity Log
export const ROLE_ALLOWED_ROUTES: Record<UserRole, string[]> = {
  'CRM Admin': [
    '/crm-dashboard', '/campaigns', '/campaign-performance', '/social-media',
    '/automation', '/contacts', '/vendor-management',
    '/customer-support-desk', '/live-chat', '/agent-performance',
    '/analytics', '/pagesense', '/sign-up-login-screen', '/admin-ticket-queue',
    '/audience', '/contacts-module',
    '/forms', '/landing-pages', '/website', '/content', '/integrations',
    '/management-dashboard', '/activity-log', '/engagement-monitoring', '/reports',
  ],
  'Customer Support': [
    '/crm-dashboard',
    '/live-chat',
    '/customer-support-desk',
    '/vendor-management',
    '/sign-up-login-screen',
    '/contacts-module',
  ],
  'Customer Support 1Tech Academy': [
    '/crm-dashboard',
    '/live-chat',
    '/customer-support-desk',
    '/contacts-module',
    '/sign-up-login-screen',
  ],
  'Customer Support Qwikkie': [
    '/crm-dashboard',
    '/live-chat',
    '/customer-support-desk',
    '/vendor-management',
    '/sign-up-login-screen',
  ],
  'Head of Customer Support': [
    '/crm-dashboard',
    '/contacts-module',
    '/vendor-management',
    '/admin-ticket-queue',
    '/live-chat',
    '/customer-support-desk',
    '/activity-log',
    '/agent-performance',
    '/analytics',
    '/sign-up-login-screen',
  ],
  'Social Media Manager': [
    '/crm-dashboard',
    '/campaigns',
    '/forms',
    '/surveys',
    '/landing-pages',
    '/pagesense',
    '/social-media',
    '/analytics',
    '/engagement-monitoring',
    '/reports',
    '/sign-up-login-screen',
  ],
  'BDM': [
    '/crm-dashboard',
    '/contacts-module',
    '/vendor-management',
    '/agent-performance',
    '/activity-log',
    '/sign-up-login-screen',
  ],
  'BDM_Academy': [
    '/crm-dashboard',
    '/contacts-module',
    '/vendor-management',
    '/agent-performance',
    '/activity-log',
    '/sign-up-login-screen',
  ],
  'BDM_Qwikkie': [
    '/crm-dashboard',
    '/contacts-module',
    '/vendor-management',
    '/agent-performance',
    '/activity-log',
    '/sign-up-login-screen',
  ],
  'BDM_Support': [
    '/crm-dashboard',
    '/contacts-module',
    '/vendor-management',
    '/sign-up-login-screen',
  ],
  'Digital Marketing': [
    '/crm-dashboard',
    '/campaigns',
    '/campaign-performance',
    '/social-media',
    '/automation',
    '/audience',
    '/forms',
    '/landing-pages',
    '/website',
    '/content',
    '/surveys',
    '/pagesense',
    '/integrations',
    '/analytics',
    '/engagement-monitoring',
    '/reports',
    '/sign-up-login-screen',
  ],
  'Management': [
    '/crm-dashboard',
    '/management-dashboard',
    '/analytics',
    '/campaign-performance',
    '/agent-performance',
    '/activity-log',
    '/sign-up-login-screen',
  ],
  'Head of Digital Media': [
    '/crm-dashboard',
    '/campaigns',
    '/campaign-performance',
    '/social-media',
    '/automation',
    '/audience',
    '/forms',
    '/landing-pages',
    '/website',
    '/content',
    '/surveys',
    '/analytics',
    '/engagement-monitoring',
    '/reports',
    '/agent-performance',
    '/pagesense',
    '/activity-log',
    '/integrations',
    '/sign-up-login-screen',
  ],
  'System Admin': [
    '/system-admin-dashboard',
    '/contacts',
    '/system-admin-user-log',
    '/sign-up-login-screen',
  ],
};

// Vendor Management write permission (BDM can add, Customer Support is view-only)
export const ROLE_VENDOR_WRITE: Record<UserRole, boolean> = {
  'CRM Admin': true,
  'Customer Support': false,
  'Customer Support 1Tech Academy': false,
  'Customer Support Qwikkie': true,
  'Head of Customer Support': false,
  'Social Media Manager': false,
  'BDM': true,
  'BDM_Academy': true,
  'BDM_Qwikkie': true,
  'BDM_Support': false,
  'Digital Marketing': false,
  'Management': false,
  'Head of Digital Media': false,
  'System Admin': false,
};

// Contact permissions: can add/edit contacts
export const ROLE_CONTACT_WRITE: Record<UserRole, boolean> = {
  'CRM Admin': true,
  'Customer Support': true,
  'Customer Support 1Tech Academy': true,
  'Customer Support Qwikkie': false,
  'Head of Customer Support': true,
  'Social Media Manager': false,
  'BDM': true,
  'BDM_Academy': true,
  'BDM_Qwikkie': true,
  'BDM_Support': true,
  'Digital Marketing': false,
  'Management': false,
  'Head of Digital Media': false,
  'System Admin': true,
};

// Contact delete permission: BDM Support cannot delete contacts
export const ROLE_CONTACT_DELETE: Record<UserRole, boolean> = {
  'CRM Admin': true,
  'Customer Support': true,
  'Customer Support 1Tech Academy': true,
  'Customer Support Qwikkie': false,
  'Head of Customer Support': false,
  'Social Media Manager': false,
  'BDM': true,
  'BDM_Academy': true,
  'BDM_Qwikkie': true,
  'BDM_Support': false,
  'Digital Marketing': false,
  'Management': false,
  'Head of Digital Media': false,
  'System Admin': true,
};

// Contact-to-vendor conversion: only BDM roles (not BDM Support)
export const ROLE_CONTACT_CONVERT: Record<UserRole, boolean> = {
  'CRM Admin': true,
  'Customer Support': false,
  'Customer Support 1Tech Academy': false,
  'Customer Support Qwikkie': false,
  'Head of Customer Support': false,
  'Social Media Manager': false,
  'BDM': true,
  'BDM_Academy': true,
  'BDM_Qwikkie': true,
  'BDM_Support': false,
  'Digital Marketing': false,
  'Management': false,
  'Head of Digital Media': false,
  'System Admin': true,
};

// Shared state — simple event-based store (no external deps)
type Listener = () => void;

class CRMStore {
  private listeners: Set<Listener> = new Set();

  currentUser: CurrentUser = {
    name: 'Adaeze Okonkwo',
    role: 'CRM Admin',
    initials: 'AO',
    email: 'adaeze.okonkwo@1techlink.ng',
  };

  brands: string[] = (() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('crm_brands');
        if (saved) {
          const parsed = JSON.parse(saved) as string[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch { /* ignore */ }
    }
    return [...DEFAULT_BRANDS];
  })();

  activities: CRMActivity[] = (() => {
    // One-time reset of legacy browser-stored activities (Activity Log / Agent Performance reset)
    if (typeof window !== 'undefined') {
      try {
        if (localStorage.getItem('crm_activities_reset_v1') !== 'done') {
          localStorage.removeItem('crm_activities');
          localStorage.setItem('crm_activities_reset_v1', 'done');
        }
      } catch { /* ignore */ }
    }
    // Load persisted activities from localStorage (only those created after the reset)
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('crm_activities');
        if (saved) {
          const parsed = JSON.parse(saved) as CRMActivity[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch { /* ignore */ }
    }
    // No seeded sample activities — the feed starts empty and fills as records are created
    return [] as CRMActivity[];
  })();

  metrics: CRMMetrics = {
    openTickets: 0,
    csatScore: 0,
    campaignOpenRate: 0,
    activeLeads: 0,
    slaBreachRisk: 0,
    avgResolutionTime: '—',
    vendorPipelineTotal: 0,
    activeProjects: 0,
  };

  vendorStages: VendorStage[] = [
    { id: 'stage-prospect', label: 'Prospect', count: 0, color: 'bg-slate-400', pct: 0 },
    { id: 'stage-lead', label: 'Lead', count: 0, color: 'bg-sky-500', pct: 0 },
    { id: 'stage-qualified', label: 'Qualified', count: 0, color: 'bg-blue-500', pct: 0 },
    { id: 'stage-onboarding', label: 'Onboarding', count: 0, color: 'bg-amber-500', pct: 0 },
    { id: 'stage-active', label: 'Active Vendor', count: 0, color: 'bg-green-500', pct: 0 },
  ];

  notifications: Array<{ id: string; type: string; message: string; time: string; read: boolean }> = [];

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  setCurrentUser(user: CurrentUser) {
    this.currentUser = user;
    this.notify();
  }

  // Brand selected in the CRM Admin dashboard dropdown ('All Brands' = no filter)
  dashboardBrand: string = 'All Brands';

  setDashboardBrand(brand: string) {
    if (this.dashboardBrand === brand) return;
    this.dashboardBrand = brand;
    this.notify();
  }

  setBrands(brands: string[]) {
    this.brands = brands;
    try {
      localStorage.setItem('crm_brands', JSON.stringify(brands));
    } catch { /* ignore */ }
    this.notify();
  }

  addBrand(name: string) {
    const trimmed = name.trim();
    if (!trimmed || this.brands.includes(trimmed)) return false;
    this.setBrands([...this.brands, trimmed]);
    return true;
  }

  addActivity(activity: Omit<CRMActivity, 'id' | 'timestamp'>) {
    const newActivity: CRMActivity = {
      ...activity,
      id: `act-${Date.now()}`,
      timestamp: Date.now(),
    };
    // Keep up to 200 activities — never delete, just cap at 200 for performance
    this.activities = [newActivity, ...this.activities].slice(0, 200);
    // Persist to localStorage so activities survive page refreshes
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('crm_activities', JSON.stringify(this.activities));
      }
    } catch { /* ignore storage errors */ }
    this.notify();
  }

  updateMetrics(updates: Partial<CRMMetrics>) {
    this.metrics = { ...this.metrics, ...updates };
    this.notify();
  }

  markNotificationRead(id: string) {
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    this.notify();
  }

  markAllNotificationsRead() {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.notify();
  }

  syncVendorStages(vendors: Array<{ stage: string }>) {
    const stageCounts: Record<string, number> = {
      Prospect: 0, Lead: 0, Qualified: 0, Onboarding: 0, Active: 0,
    };
    vendors.forEach((v) => {
      if (v.stage in stageCounts) stageCounts[v.stage]++;
    });
    const total = Object.values(stageCounts).reduce((a, b) => a + b, 0) || 1;
    this.vendorStages = [
      { id: 'stage-prospect', label: 'Prospect', count: stageCounts.Prospect, color: 'bg-slate-400', pct: Math.round((stageCounts.Prospect / total) * 100) },
      { id: 'stage-lead', label: 'Lead', count: stageCounts.Lead, color: 'bg-sky-500', pct: Math.round((stageCounts.Lead / total) * 100) },
      { id: 'stage-qualified', label: 'Qualified', count: stageCounts.Qualified, color: 'bg-blue-500', pct: Math.round((stageCounts.Qualified / total) * 100) },
      { id: 'stage-onboarding', label: 'Onboarding', count: stageCounts.Onboarding, color: 'bg-amber-500', pct: Math.round((stageCounts.Onboarding / total) * 100) },
      { id: 'stage-active', label: 'Active Vendor', count: stageCounts.Active, color: 'bg-green-500', pct: Math.round((stageCounts.Active / total) * 100) },
    ];
    this.notify();
  }
}

export const crmStore = new CRMStore();
