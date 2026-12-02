'use client';
import React, { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import { useRouter, usePathname } from 'next/navigation';
import { crmStore, ROLE_ALLOWED_ROUTES, UserRole } from '@/lib/crmStore';
import { createClient } from '@/lib/supabase/client';

interface AppLayoutProps {
  children: React.ReactNode;
  currentPath?: string;
}

export default function AppLayout({ children, currentPath = '/' }: AppLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [, setStoreVersion] = useState(0);
  const router = useRouter();
  const pathname = usePathname();

  // Restore user role from Supabase on mount/refresh
  useEffect(() => {
    let cancelled = false;
    const restoreUser = async () => {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        // Not signed in — send to login
        if (!cancelled) router.replace('/sign-up-login-screen');
        return;
      }

      const { data: profile } = await supabase
        .from('user_profiles')
        .select('full_name, role, email, department')
        .eq('id', session.user.id)
        .single();

      if (cancelled) return;

      if (profile) {
        const name = profile.full_name || session.user.email || 'User';
        const initials = name
          .split(' ')
          .map((n: string) => n[0])
          .join('')
          .toUpperCase()
          .slice(0, 2);
        let resolvedRole = (profile.role || crmStore.currentUser.role || 'Customer Support') as UserRole;
        if (resolvedRole === ('BDM Support' as UserRole)) resolvedRole = 'BDM_Support';
        if (resolvedRole === ('Digital Marketing Support' as UserRole)) resolvedRole = 'Digital Marketing';
        if (resolvedRole === 'BDM') {
          const lower = (profile.full_name || '').toLowerCase();
          if (lower.includes('academy')) resolvedRole = 'BDM_Academy';
          else if (lower.includes('qwikkie')) resolvedRole = 'BDM_Qwikkie';
        }
        crmStore.setCurrentUser({
          ...crmStore.currentUser,
          name,
          role: resolvedRole,
          initials,
          email: profile.email || session.user.email || '',
          id: session.user.id,
          department: profile.department || crmStore.currentUser.department,
        });
      }
      setProfileReady(true);
    };
    restoreUser().catch(() => {
      if (!cancelled) setProfileReady(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-evaluate the guard whenever the store's user changes (role updated by admin, etc.)
  useEffect(() => {
    const unsub = crmStore.subscribe(() => setStoreVersion((v) => v + 1));
    return unsub;
  }, []);

  // Keep the signed-in user's role/name in sync in real time (e.g. role changed by an admin)
  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled || !session?.user) return;
      const uid = session.user.id;
      channel = supabase
        .channel(`applayout-profile-${uid}-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'user_profiles', filter: `id=eq.${uid}` },
          (payload) => {
            const p = payload.new as { full_name?: string; role?: string; email?: string };
            if (!p?.role) return;
            const name = p.full_name || crmStore.currentUser.name || 'User';
            const initials = name
              .split(' ')
              .map((n: string) => n[0])
              .join('')
              .toUpperCase()
              .slice(0, 2);
            let role = p.role as UserRole;
            if (role === ('BDM Support' as UserRole)) role = 'BDM_Support';
            if (role === 'BDM') {
              const lower = name.toLowerCase();
              if (lower.includes('academy')) role = 'BDM_Academy';
              else if (lower.includes('qwikkie')) role = 'BDM_Qwikkie';
            }
            crmStore.setCurrentUser({
              ...crmStore.currentUser,
              name,
              role,
              initials,
              email: p.email || crmStore.currentUser.email,
              id: uid,
            });
          }
        )
        .subscribe();
    });

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    // Route guard: only decide once the real profile is loaded, so the default
    // store user (CRM Admin) can never grant access on a direct link / refresh.
    if (!profileReady) return;
    const user = crmStore.currentUser;
    const routeRole: UserRole =
      user.role === 'BDM_Academy' || user.role === 'BDM_Qwikkie' ? 'BDM' : user.role;
    // Unknown role => least privilege (Customer Support), never Admin
    const allowed = ROLE_ALLOWED_ROUTES[routeRole] || ROLE_ALLOWED_ROUTES['Customer Support'];
    // pathname is the source of truth; currentPath is only a fallback
    const path = pathname || currentPath || '/';

    // Skip guard for login/signup page
    if (path === '/sign-up-login-screen' || path === '/') return;

    const hasAccess = allowed.some((r) => path === r || path.startsWith(r + '/'));
    if (!hasAccess) {
      router.replace(routeRole === 'System Admin' ? '/system-admin-dashboard' : '/crm-dashboard');
    }
  }, [currentPath, pathname, router, profileReady, crmStore.currentUser.role]);

  const guardPath = pathname || currentPath || '/';
  const guardRole: UserRole =
    crmStore.currentUser.role === 'BDM_Academy' || crmStore.currentUser.role === 'BDM_Qwikkie' ?'BDM'
      : crmStore.currentUser.role;
  const guardAllowed = ROLE_ALLOWED_ROUTES[guardRole] || ROLE_ALLOWED_ROUTES['Customer Support'];
  const accessConfirmed =
    profileReady &&
    (guardPath === '/sign-up-login-screen' ||
      guardPath === '/' ||
      guardAllowed.some((r) => guardPath === r || guardPath.startsWith(r + '/')));

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-foreground/30 z-40 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
        currentPath={currentPath}
      />

      {/* Main area */}
      <div
        className="flex flex-col flex-1 min-w-0 transition-all duration-300"
        style={{ marginLeft: 0 }}
      >
        <Topbar
          onMenuClick={() => setMobileSidebarOpen(true)}
          onCollapseClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          sidebarCollapsed={sidebarCollapsed}
        />
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-screen-2xl mx-auto px-6 lg:px-8 xl:px-10 py-6">
            {accessConfirmed ? (
              children
            ) : (
              <div className="flex items-center justify-center py-24 text-sm text-muted-foreground">
                Checking access…
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}