'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { crmStore, UserRole } from '@/lib/crmStore';
import { logAgentSession, setUserPresence } from '@/lib/supabase/crmService';

const AuthContext = createContext<any>({});

const INACTIVITY_LIMIT_MS = 15 * 60 * 1000;
const MANUAL_STATUS_KEY = 'crm_manual_status';

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

// Map DB role string to UserRole type, handling BDM sub-accounts
function mapRole(dbRole: string, fullName?: string): UserRole {
  if (dbRole === 'BDM') {
    // Determine BDM sub-account from full name
    if (fullName?.toLowerCase().includes('academy')) return 'BDM_Academy';
    if (fullName?.toLowerCase().includes('qwikkie')) return 'BDM_Qwikkie';
    return 'BDM';
  }
  // Handle display name variants
  if (dbRole === 'BDM Support') return 'BDM_Support';
  if (dbRole === 'Digital Marketing Support') return 'Digital Marketing';
  const validRoles: UserRole[] = ['CRM Admin', 'Customer Support', 'Customer Support 1Tech Academy', 'Customer Support Qwikkie', 'BDM', 'BDM_Academy', 'BDM_Qwikkie', 'BDM_Support', 'Digital Marketing', 'Head of Digital Media', 'Management', 'System Admin', 'Head of Customer Support', 'Social Media Manager'];
  if (validRoles.includes(dbRole as UserRole)) return dbRole as UserRole;
  return 'Customer Support';
}

function getBDMAccount(role: UserRole, fullName?: string): 'Academy' | 'Qwikkie' | undefined {
  if (role === 'BDM_Academy') return 'Academy';
  if (role === 'BDM_Qwikkie') return 'Qwikkie';
  if (role === 'BDM') {
    if (fullName?.toLowerCase().includes('academy')) return 'Academy';
    if (fullName?.toLowerCase().includes('qwikkie')) return 'Qwikkie';
  }
  return undefined;
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<any>(null);
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<any>(null);
  const supabase = createClient();

  async function fetchAndSetProfile(userId: string) {
    try {
      const { data } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (data) {
        setUserProfile(data);
        // Sync crmStore with logged-in user
        const mappedRole = mapRole(data.role || 'Customer Support', data.full_name);
        const bdmAccount = getBDMAccount(mappedRole, data.full_name);
        const initials = (data.full_name || data.email || 'U')
          .split(' ')
          .map((n: string) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase();
        crmStore.setCurrentUser({
          id: data.id,
          name: data.full_name || data.email || 'User',
          role: mappedRole,
          initials,
          email: data.email || '',
          bdmAccount,
          department: data.department || undefined,
          brand: data.brand || undefined,
        });
      }
    } catch {
      // silently fail
    }
  }

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      // Every fresh app open starts at the sign-in page: end any lingering session
      // from a previous visit (sessionStorage is cleared when the tab/app is closed).
      if (session?.user && typeof window !== 'undefined') {
        let alreadyActive = false;
        try {
          alreadyActive = window.sessionStorage.getItem('crm_session_active') === '1';
        } catch {
          alreadyActive = true;
        }
        if (!alreadyActive) {
          try {
            await setUserPresence(session.user.id, 'Offline', 'auto');
            await logAgentSession('logout');
          } catch {
            // ignore
          }
          await supabase.auth.signOut();
          setSession(null);
          setUser(null);
          setUserProfile(null);
          setLoading(false);
          if (window.location.pathname !== '/sign-up-login-screen') {
            window.location.replace('/sign-up-login-screen');
          }
          return;
        }
      }
      // Ignore anonymous/guest sessions — treat them as logged out
      if (session?.user?.is_anonymous) {
        supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setUserProfile(null);
        crmStore.setCurrentUser({
          name: '',
          role: 'Customer Support',
          initials: '',
          email: '',
        });
        setLoading(false);
        return;
      }
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        try { window.sessionStorage.setItem('crm_session_active', '1'); } catch { /* ignore */ }
        fetchAndSetProfile(session.user.id);
      }
      setLoading(false);
    });

    // Listen for auth changes
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      // On sign-out the page is replaced by a full navigation to the login screen.
      // Keep the current account on screen until then (no default account flash).
      if (_event === 'SIGNED_OUT') {
        setLoading(false);
        return;
      }
      // Ignore anonymous/guest sessions — treat them as logged out
      if (session?.user?.is_anonymous) {
        supabase.auth.signOut();
        setSession(null);
        setUser(null);
        setUserProfile(null);
        crmStore.setCurrentUser({
          name: '',
          role: 'Customer Support',
          initials: '',
          email: '',
        });
        setLoading(false);
        return;
      }
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchAndSetProfile(session.user.id);
      } else {
        setUserProfile(null);
        // Reset crmStore on logout — use empty values so no "Guest" name appears
        crmStore.setCurrentUser({
          name: '',
          role: 'Customer Support',
          initials: '',
          email: '',
        });
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Real-time sync of the signed-in user's own profile (role changes, profile updates,
  // deactivation, password resets) so every open session/device reflects the change instantly.
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;

    const channel = supabase
      .channel(`own-profile-${userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_profiles', filter: `id=eq.${userId}` },
        async (payload) => {
          if (payload.eventType === 'DELETE') {
            await logAgentSession('logout');
            await supabase.auth.signOut();
            try { window.sessionStorage.removeItem('crm_session_active'); } catch { /* ignore */ }
            if (typeof window !== 'undefined') window.location.href = '/sign-up-login-screen';
            return;
          }
          const row = payload.new as { is_active?: boolean } | undefined;
          if (row && row.is_active === false) {
            await setUserPresence(userId, 'Offline', 'auto');
            await logAgentSession('logout');
            await supabase.auth.signOut();
            try { window.sessionStorage.removeItem('crm_session_active'); } catch { /* ignore */ }
            if (typeof window !== 'undefined') window.location.href = '/sign-up-login-screen';
            return;
          }
          fetchAndSetProfile(userId);
        }
      )
      .subscribe();

    const resync = () => {
      if (document.visibilityState === 'visible') fetchAndSetProfile(userId);
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('online', resync);

    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', resync);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Email/Password Sign Up
  const signUp = async (email: string, password: string, metadata: any = {}) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: metadata?.fullName || '',
          role: metadata?.role || '',
          avatar_url: metadata?.avatarUrl || ''
        }
      }
    });
    if (error) throw error;

    if (data?.user && !data?.session) {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (!signInError && signInData?.session) {
        return { user: signInData.user, session: signInData.session };
      }
    }

    return data;
  };

  // Email/Password Sign In
  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });
    if (error) {
      if (error.message?.toLowerCase().includes('email not confirmed')) {
        throw new Error('Your email address has not been confirmed. Please check your inbox or use the "Setup Accounts" button if you are a demo user.');
      }
      throw error;
    }
    if (data?.user) {
      try {
        window.sessionStorage.setItem('crm_session_active', '1');
        window.localStorage.removeItem(`${MANUAL_STATUS_KEY}:${data.user.id}`);
      } catch {
        // ignore
      }
      await fetchAndSetProfile(data.user.id);
      await logAgentSession('login');
      // Fresh login: user is online until they choose otherwise
      try { window.localStorage.removeItem(`${MANUAL_STATUS_KEY}:${data.user.id}`); } catch { /* ignore */ }
      await setUserPresence(data.user.id, 'Online', 'auto');
    }
    return data;
  };

  // Sign Out — keeps the current account on screen until sign-out completes,
  // then goes straight to the login page (no intermediate default account).
  const signOut = async () => {
    const uid = user?.id || session?.user?.id;
    try {
      // Set offline + record logout while the session is still valid
      try { if (uid) window.localStorage.removeItem(`${MANUAL_STATUS_KEY}:${uid}`); } catch { /* ignore */ }
      if (uid) await setUserPresence(uid, 'Offline', 'auto');
      await logAgentSession('logout');
    } catch {
      // never block logout on bookkeeping
    }
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem('crm_session_active');
        if (uid) window.localStorage.removeItem(`${MANUAL_STATUS_KEY}:${uid}`);
      }
    } catch {
      // ignore
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    // Full navigation replaces the page, so the store reset is never rendered.
    if (typeof window !== 'undefined') {
      window.location.replace('/sign-up-login-screen');
    }
  };

  // Auto-offline after 15 minutes of inactivity (unless the user chose a status manually)
  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;

    let lastActivity = Date.now();
    let wentIdle = false;

    const hasManualStatus = () => {
      try {
        return !!window.localStorage.getItem(`${MANUAL_STATUS_KEY}:${uid}`);
      } catch {
        return false;
      }
    };

    const onActivity = () => {
      lastActivity = Date.now();
      if (wentIdle) {
        wentIdle = false;
        // Only restore Online if the idle logic itself set Offline (never override a chosen status)
        if (!hasManualStatus()) setUserPresence(uid, 'Online', 'auto');
      }
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));

    const timer = window.setInterval(() => {
      if (wentIdle) return;
      if (Date.now() - lastActivity >= INACTIVITY_LIMIT_MS && !hasManualStatus()) {
        wentIdle = true;
        setUserPresence(uid, 'Offline', 'auto');
      }
    }, 30 * 1000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(timer);
    };
  }, [user?.id]);

  // Get Current User
  const getCurrentUser = async () => {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  };

  // Check if Email is Verified
  const isEmailVerified = () => {
    return user?.email_confirmed_at !== null;
  };

  // Get User Profile from Database
  const getUserProfile = async () => {
    if (!user) return null;
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .single();
    if (error) throw error;
    if (data) setUserProfile(data);
    return data;
  };

  const value = {
    user,
    session,
    loading,
    userProfile,
    signUp,
    signIn,
    signOut,
    getCurrentUser,
    isEmailVerified,
    getUserProfile
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
