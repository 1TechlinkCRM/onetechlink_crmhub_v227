'use client';
import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import MetricsBentoGrid from './components/MetricsBentoGrid';
import DashboardCharts from './components/DashboardCharts';
import ActivityFeed from './components/ActivityFeed';
import VendorPipeline from './components/VendorPipeline';
import TopAgentsTable from './components/TopAgentsTable';
import DashboardHeader from './components/DashboardHeader';
import CustomerSupportDashboard from './components/CustomerSupportDashboard';
import HeadOfCustomerSupportDashboard from './components/HeadOfCustomerSupportDashboard';
import BDMDashboard from './components/BDMDashboard';
import BDMSupportDashboard from './components/BDMSupportDashboard';
import MarketingDashboard from './components/MarketingDashboard';
import { crmStore, UserRole } from '@/lib/crmStore';
import { useRouter } from 'next/navigation';

function AdminDashboard() {
  const [brand, setBrand] = useState<string>(crmStore?.dashboardBrand);
  useEffect(() => {
    const unsub = crmStore?.subscribe(() => setBrand(crmStore?.dashboardBrand));
    return unsub;
  }, []);
  const isAll = brand === 'All Brands';
  const isAcademy = brand === '1Tech Academy';

  return (
    <div className="space-y-6 fade-in">
      <DashboardHeader />
      <MetricsBentoGrid />
      <DashboardCharts />
      {!isAll && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <TopAgentsTable />
          </div>
          <div className="lg:col-span-1 space-y-6">
            {!isAcademy && <VendorPipeline />}
            <ActivityFeed />
          </div>
        </div>
      )}
      {isAll && <ActivityFeed />}
    </div>
  );
}

export default function CRMDashboard() {
  const [role, setRole] = useState<UserRole>(crmStore?.currentUser?.role);
  const router = useRouter();

  useEffect(() => {
    setRole(crmStore?.currentUser?.role);
    const unsub = crmStore?.subscribe(() => {
      setRole(crmStore?.currentUser?.role);
    });
    return unsub;
  }, []);

  // Redirect Management users to their dedicated dashboard
  useEffect(() => {
    if (role === 'Management') {
      router?.replace('/management-dashboard');
    }
    if (role === 'System Admin') {
      router?.replace('/system-admin-dashboard');
    }
  }, [role, router]);

  const renderDashboard = () => {
    switch (role) {
      case 'Customer Support':
      case 'Customer Support 1Tech Academy':
      case 'Customer Support Qwikkie':
        return <CustomerSupportDashboard />;
      case 'Head of Customer Support':
        return <HeadOfCustomerSupportDashboard />;
      case 'Social Media Manager':
        return <MarketingDashboard />;
      case 'BDM': case'BDM_Academy': case'BDM_Qwikkie':
        return <BDMDashboard />;
      case 'BDM_Support':
        return <BDMSupportDashboard />;
      case 'Digital Marketing': case'Head of Digital Media':
        return <MarketingDashboard />;
      case 'Management':
        return null; // redirecting
      case 'CRM Admin':
      default:
        return <AdminDashboard />;
    }
  };

  return (
    <AppLayout currentPath="/crm-dashboard">
      {renderDashboard()}
    </AppLayout>
  );
}