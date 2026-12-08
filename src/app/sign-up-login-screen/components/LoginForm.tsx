'use client';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import Icon from '@/components/ui/AppIcon';
import { toast } from 'sonner';
import { crmStore } from '@/lib/crmStore';
import { useAuth } from '@/contexts/AuthContext';

interface LoginFormData {
  email: string;
  password: string;
  remember: boolean;
}

const demoCredentials = [
  { role: 'CRM Admin' as const, email: 'admin@1techlink.ng', password: 'Admin@1234', name: 'Adaeze Okonkwo', initials: 'AO' },
  { role: 'System Admin' as const, email: 'sysadmin@1techlink.ng', password: 'SysAdmin@1234', name: 'System Administrator', initials: 'SA' },
  { role: 'Head of Customer Support' as const, email: 'head.customersupport@1techlink.ng', password: 'HeadCS@1234', name: 'Amaka Okafor', initials: 'AO' },
  { role: 'Customer Support 1Tech Academy' as const, email: 'support@1techlink.ng', password: 'Support@1234', name: 'Ngozi Eze', initials: 'NE' },
  { role: 'Customer Support Qwikkie' as const, email: 'support2@1techlink.ng', password: 'Support@1234', name: 'Emeka Obi', initials: 'EO' },
  { role: 'Head of Digital Media' as const, email: 'head.marketing@1techlink.ng', password: 'HeadMkt@1234', name: 'Tolu Adesanya', initials: 'TA' },
  { role: 'Digital Marketing' as const, email: 'marketing@1techlink.ng', password: 'Marketing@1234', name: 'Chidinma Eze', initials: 'CE' },
  { role: 'Social Media Manager' as const, email: 'socialmedia.manager@1techlink.ng', password: 'SocialMgr@1234', name: 'Bola Adewale', initials: 'BA' },
  { role: 'BDM' as const, email: 'bdm@1techlink.ng', password: 'BDM@1234', name: 'Rotimi Adeyemi', initials: 'RA' },
  { role: 'BDM_Support' as const, email: 'bdm.support@1techlink.ng', password: 'BDMSupport@1234', name: 'BDM Support', initials: 'BS' },
];

// LoginForm no longer accepts onSwitchToSignup — account creation is admin-only
export default function LoginForm() {
  const router = useRouter();
  const { signIn, getUserProfile } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [seedMessage, setSeedMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
    setError,
  } = useForm<LoginFormData>({
    defaultValues: { email: '', password: '', remember: false },
  });

  async function onSubmit(data: LoginFormData) {
    setIsLoading(true);
    try {
      const authData = await signIn(data.email, data.password);

      let profile: any = null;
      try {
        profile = await getUserProfile();
      } catch {
        // Profile fetch failed — fall through to demo fallback
      }

      if (profile) {
        const initials = (profile.full_name || '')
          .split(' ')
          .filter(Boolean)
          .map((n: string) => n[0])
          .join('')
          .toUpperCase()
          .slice(0, 2) || 'U';

        crmStore.setCurrentUser({
          name: profile.full_name || data.email,
          role: profile.role || 'CRM Admin',
          initials,
          email: data.email,
          id: authData?.user?.id,
        });
      } else {
        const match = demoCredentials.find((c) => c.email === data.email);
        crmStore.setCurrentUser({
          name: match?.name || data.email,
          role: match?.role || 'CRM Admin',
          initials: match?.initials || data.email[0].toUpperCase(),
          email: data.email,
          id: authData?.user?.id,
        });
      }

      toast.success('Welcome back!');
      router.push('/crm-dashboard');
    } catch (err: any) {
      const msg: string = err?.message || '';
      if (msg.toLowerCase().includes('email not confirmed') || msg.toLowerCase().includes('not confirmed')) {
        setError('email', { message: 'Email not confirmed. Check your inbox or use "Setup Accounts" to reset demo users.' });
      } else if (msg.toLowerCase().includes('invalid login') || msg.toLowerCase().includes('invalid credentials') || msg.toLowerCase().includes('invalid email or password')) {
        setError('email', { message: 'Invalid credentials — please check your email and password.' });
      } else if (msg) {
        setError('email', { message: msg });
      } else {
        setError('email', { message: 'Sign in failed. Please try again.' });
      }
    } finally {
      setIsLoading(false);
    }
  }

  async function seedDemoUsers() {
    setIsSeedingDemo(true);
    setSeedMessage(null);
    try {
      const res = await fetch('/api/seed-demo-users', { method: 'POST' });
      const json = await res.json();
      if (json.success || res.status === 200) {
        setSeedMessage({ type: 'success', text: 'Demo accounts created! You can now sign in with any demo credential.' });
      } else if (res.status === 207) {
        const errors = json.results?.filter((r: any) => r.status === 'error') || [];
        if (errors.length > 0) {
          const detail = errors[0]?.message ? ` — ${errors[0].message}` : '';
          setSeedMessage({ type: 'error', text: `Some accounts failed: ${errors.map((e: any) => e.email).join(', ')}${detail}` });
        } else {
          setSeedMessage({ type: 'success', text: 'Demo accounts are ready! You can now sign in.' });
        }
      } else {
        setSeedMessage({ type: 'error', text: json.error || 'Failed to seed demo users. Make sure SUPABASE_SERVICE_ROLE_KEY is set in your .env file.' });
      }
    } catch {
      setSeedMessage({ type: 'error', text: 'Network error. Please try again.' });
    } finally {
      setIsSeedingDemo(false);
    }
  }

  function autofill(cred: typeof demoCredentials[0]) {
    setValue('email', cred.email);
    setValue('password', cred.password);
    toast.info(`${cred.role} credentials filled`);
  }

  return (
    <div className="space-y-6 fade-in">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Email */}
        <div>
          <label className="block text-sm font-semibold text-foreground mb-1.5" htmlFor="login-email">
            Work Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@1techlink.ng"
            className={`input-field ${errors.email ? 'border-red-400 focus:ring-red-300' : ''}`}
            {...register('email', {
              required: 'Email address is required',
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' },
            })}
          />
          {errors.email && (
            <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
              <Icon name="ExclamationCircleIcon" size={12} />
              {errors.email.message}
            </p>
          )}
        </div>

        {/* Password */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-sm font-semibold text-foreground" htmlFor="login-password">
              Password
            </label>
            <button type="button" className="text-xs text-primary font-medium hover:underline">
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              className={`input-field pr-10 ${errors.password ? 'border-red-400 focus:ring-red-300' : ''}`}
              {...register('password', {
                required: 'Password is required',
                minLength: { value: 6, message: 'Password must be at least 6 characters' },
              })}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              tabIndex={-1}
            >
              <Icon name={showPassword ? 'EyeSlashIcon' : 'EyeIcon'} size={16} />
            </button>
          </div>
          {errors.password && (
            <p className="mt-1.5 text-xs text-red-600 flex items-center gap-1">
              <Icon name="ExclamationCircleIcon" size={12} />
              {errors.password.message}
            </p>
          )}
        </div>

        {/* Remember me */}
        <div className="flex items-center gap-2">
          <input
            id="login-remember"
            type="checkbox"
            className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer"
            {...register('remember')}
          />
          <label htmlFor="login-remember" className="text-sm text-muted-foreground cursor-pointer">
            Keep me signed in for 30 days
          </label>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full py-3 text-sm justify-center"
          style={{ minHeight: '44px' }}
        >
          {isLoading ? (
            <>
              <Icon name="ArrowPathIcon" size={16} className="animate-spin" />
              Signing in…
            </>
          ) : (
            <>
              <Icon name="ArrowRightOnRectangleIcon" size={16} />
              Sign In
            </>
          )}
        </button>
      </form>

      {/* Seed message */}
      {seedMessage && (
        <div className={`flex items-start gap-2 p-3 rounded-lg border text-xs ${seedMessage.type === 'success' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
          <Icon name={seedMessage.type === 'success' ? 'CheckCircleIcon' : 'ExclamationCircleIcon'} size={14} className="flex-shrink-0 mt-0.5" />
          {seedMessage.text}
        </div>
      )}

      {/* Demo credentials */}
      <div className="border border-border rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-muted/50 border-b border-border">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Demo Credentials</p>
          <button
            type="button"
            onClick={seedDemoUsers}
            disabled={isSeedingDemo}
            className="text-xs text-primary font-medium hover:underline flex items-center gap-1 disabled:opacity-50"
          >
            {isSeedingDemo ? (
              <><Icon name="ArrowPathIcon" size={12} className="animate-spin" /> Setting up…</>
            ) : (
              <><Icon name="UserPlusIcon" size={12} /> Setup Accounts</>
            )}
          </button>
        </div>
        <div className="divide-y divide-border max-h-52 overflow-y-auto">
          {demoCredentials.map((cred) => (
            <button
              key={cred.email}
              type="button"
              onClick={() => autofill(cred)}
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/40 transition-colors text-left"
            >
              <div>
                <p className="text-xs font-semibold text-foreground">{cred.role}</p>
                <p className="text-xs text-muted-foreground">{cred.email}</p>
              </div>
              <Icon name="ArrowRightIcon" size={12} className="text-muted-foreground" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}