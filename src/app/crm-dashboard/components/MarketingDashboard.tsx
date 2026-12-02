'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface SocialStat { platform: string; followers: string; engagement: string; growth: string; icon: string; color: string; textColor: string; iconColor: string }
interface CampaignPerf { name: string; platform: string; openRate: number; clicks: number; conversions: number }
interface ChartPoint { name: string; Instagram: number; LinkedIn: number; Facebook: number; TikTok: number; Email: number }
interface MarketingActivity { id: string; message: string; time: string; icon: string; color: string; bg: string }

const socialStats: SocialStat[] = [];

const campaignPerformance: CampaignPerf[] = [];

const campaignChartData: ChartPoint[] = [];

const marketingActivities: MarketingActivity[] = [];

const CHART_COLORS = ['#ec4899', '#3b82f6', '#6366f1', '#a855f7', '#64748b'];

export default function MarketingDashboard() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);

  useEffect(() => {
    const d = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    setDateStr(d.toLocaleDateString('en-GB', options));
    const unsub = crmStore.subscribe(() => setCurrentUser({ ...crmStore.currentUser }));
    return unsub;
  }, []);

  return (
    <div className="space-y-6 fade-in">
      {/* Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Welcome back, {currentUser.name} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {dateStr} · Marketing Dashboard
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-50 border border-pink-200">
          <Icon name="MegaphoneIcon" size={14} className="text-pink-600" />
          <span className="text-xs font-medium text-pink-700">Marketing</span>
        </div>
      </div>

      {/* Social Media Stats */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-foreground">Social Media Stats</h2>
          <Link href="/social-media" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
            Manage Social Media <Icon name="ArrowRightIcon" size={12} />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {socialStats.length === 0 && (
            <div className="col-span-full rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              No social accounts connected yet
            </div>
          )}
          {socialStats.map((stat) => (
            <div key={stat.platform} className={`rounded-xl border p-4 ${stat.color}`}>
              <div className="flex items-center justify-between mb-2">
                <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} className={stat.iconColor} />
                <span className={`text-xs font-semibold ${stat.growth.startsWith('+') ? 'text-green-600' : 'text-red-600'}`}>
                  {stat.growth}
                </span>
              </div>
              <p className={`text-lg font-bold ${stat.textColor}`}>{stat.followers}</p>
              <p className={`text-xs font-semibold ${stat.textColor} mt-0.5`}>{stat.platform}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Engagement: {stat.engagement}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Campaign Performance Chart */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Campaign Performance by Platform</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Weekly reach across social channels</p>
          </div>
          <Link href="/campaigns" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
            View Campaigns <Icon name="ArrowRightIcon" size={12} />
          </Link>
        </div>
        <div className="p-5">
          <div className="h-52">
            {campaignChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">No campaign data yet</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={campaignChartData} barSize={10}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
                  <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                  {['Instagram', 'LinkedIn', 'Facebook', 'TikTok', 'Email'].map((key, i) => (
                    <Bar key={key} dataKey={key} fill={CHART_COLORS[i]} radius={[3, 3, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        {/* Campaign Table */}
        <div className="border-t border-border">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-5 py-2.5 text-xs font-semibold text-muted-foreground">Campaign</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground">Platform</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-muted-foreground">Clicks</th>
                  <th className="text-right px-5 py-2.5 text-xs font-semibold text-muted-foreground">Conversions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {campaignPerformance.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-6 text-center text-sm text-muted-foreground">
                      No campaigns yet
                    </td>
                  </tr>
                )}
                {campaignPerformance.map((c) => (
                  <tr key={c.name} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3 font-medium text-foreground">{c.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{c.platform}</td>
                    <td className="px-4 py-3 text-right text-foreground">{c.clicks.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right text-green-600 font-semibold">{c.conversions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Marketing Activity History */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Marketing Activity History</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Recent marketing actions and events</p>
        </div>
        <div className="divide-y divide-border">
          {marketingActivities.length === 0 && (
            <div className="px-5 py-6 text-center text-sm text-muted-foreground">No recent activity</div>
          )}
          {marketingActivities.map((act) => (
            <div key={act.id} className="flex items-start gap-3 px-5 py-3">
              <div className={`w-7 h-7 rounded-full ${act.bg} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                <Icon name={act.icon as Parameters<typeof Icon>[0]['name']} size={14} className={act.color} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-foreground leading-snug">{act.message}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{act.time}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
