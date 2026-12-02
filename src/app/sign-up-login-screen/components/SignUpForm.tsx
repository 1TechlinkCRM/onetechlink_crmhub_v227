'use client';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { useAuth } from '@/contexts/AuthContext';

// This page is only accessible to CRM Admins and System Admins.
// All other users are redirected to the login page.
// Account creation is managed from the User Management section in the admin panel.
export default function SignUpForm() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (loading) return;
    const currentUser = crmStore?.currentUser;
    if (!user || !currentUser?.role) {
      // Not logged in — redirect to login
      router?.replace('/sign-up-login-screen');
      return;
    }
    if (currentUser?.role === 'CRM Admin') {
      // Admin can create accounts — redirect to dashboard where user management is accessible
      router?.replace('/crm-dashboard');
    } else {
      // Non-admin — block access
      setChecking(false);
    }
  }, [user, loading, router]);

  if (loading || checking) return null;

  return (
    <AppLayout currentPath="/sign-up-login-screen">
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mb-4">
          <Icon name="LockClosedIcon" size={28} className="text-red-600" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">Access Restricted</h2>
        <p className="text-sm text-muted-foreground max-w-sm mb-6">
          Account creation is restricted to CRM Admins only. Please contact your system administrator to create a new account.
        </p>
        <button onClick={() => router?.push('/sign-up-login-screen')} className="btn-primary text-sm">
          Return to Login
        </button>
      </div>
    </AppLayout>
  );
}