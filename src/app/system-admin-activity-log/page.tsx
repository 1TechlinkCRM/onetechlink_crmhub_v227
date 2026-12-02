'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function SystemAdminActivityLogPage() {
  const router = useRouter();
  useEffect(() => {
    router?.replace('/crm-dashboard');
  }, [router]);
  return null;
}
