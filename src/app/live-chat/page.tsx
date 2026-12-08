'use client';
import React, { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { subscribeToTickets, fetchChatSessions, insertChatSession, updateChatSession, subscribeToChatSessions, ChatSessionRow, createTicketFromChat } from '@/lib/supabase/crmService';
import { crmStore, userFixedBrand } from '@/lib/crmStore';
import { createClient } from '@/lib/supabase/client';

interface ChatSession {
  id: string;
  visitor: string;
  channel: 'LMS' | 'Qwikkie App' | 'WhatsApp' | 'Website' | 'App' | 'Facebook' | 'Instagram' | 'X' | 'LinkedIn';
  status: 'Active' | 'Queued' | 'Closed' | 'Bot';
  agent: string;
  agentStatus: 'Online' | 'Busy' | 'Offline';
  startTime: string;
  duration: string;
  messages: number;
  convertedToTicket: boolean;
  ticketId?: string;
  brand: string;
}

function rowToSession(row: ChatSessionRow): ChatSession {
  return {
    id: row.session_id,
    visitor: row.visitor,
    channel: row.channel as ChatSession['channel'],
    status: row.status as ChatSession['status'],
    agent: row.agent,
    agentStatus: row.agentStatus as ChatSession['agentStatus'],
    startTime: row.start_time,
    duration: row.duration,
    messages: row.messages,
    convertedToTicket: row.converted_to_ticket,
    ticketId: row.ticket_id || undefined,
    brand: row.brand,
  };
}

const AGENTS = ['Ngozi Eze', 'Adaeze Okonkwo', 'Emeka Obi', 'Tunde Bakare', 'Chidinma Eze'];

const statusColors: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Queued: 'bg-amber-100 text-amber-700',
  Closed: 'bg-gray-100 text-gray-600',
  Bot: 'bg-blue-100 text-blue-700',
};

const channelColors: Record<string, string> = {
  Website: 'bg-purple-100 text-purple-700',
  App: 'bg-sky-100 text-sky-700',
  Facebook: 'bg-blue-100 text-blue-700',
  Instagram: 'bg-pink-100 text-pink-700',
  X: 'bg-gray-100 text-gray-800',
  LinkedIn: 'bg-sky-100 text-sky-700',
  WhatsApp: 'bg-green-100 text-green-700',
  LMS: 'bg-indigo-100 text-indigo-700',
  '1Tech Academy LMS': 'bg-indigo-100 text-indigo-700',
  'Qwikkie App': 'bg-orange-100 text-orange-700',
};

const agentStatusColors: Record<string, string> = {
  Online: 'bg-green-500',
  Busy: 'bg-yellow-400',
  Offline: 'bg-red-500',
};

const agentStatusBadge: Record<string, string> = {
  Online: 'bg-green-100 text-green-700',
  Busy: 'bg-yellow-100 text-yellow-700',
  Offline: 'bg-red-100 text-red-700',
};

const LIVE_CHAT_CHANNELS = ['LMS', 'Qwikkie App', 'WhatsApp', 'Website', 'App', 'Facebook', 'Instagram', 'X', 'LinkedIn'] as const;

// Unified social media channels — Qwikkie App, 1Tech Academy LMS, WhatsApp (+ extensible)
const DEFAULT_SOCIAL_CHANNELS = ['Qwikkie App', '1Tech Academy LMS', 'WhatsApp'] as const;

// Default brands — extensible
const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];

interface ChatSettings {
  autoGreeting: boolean;
  chatbot: boolean;
  queueManagement: boolean;
  chatToTicket: boolean;
  historyLogging: boolean;
  offlineMessages: boolean;
  unifiedSocialInbox: boolean;
}

interface Toast { id: number; msg: string; type: 'success' | 'info' }

export default function LiveChatPage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'sessions' | 'social' | 'settings'>('sessions');
  const [chatOnline, setChatOnline] = useState(true);
  const [assignTarget, setAssignTarget] = useState<ChatSession | null>(null);
  const [selectedAgent, setSelectedAgent] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [newChatModal, setNewChatModal] = useState(false);
  const [newChatForm, setNewChatForm] = useState({
    visitor: '',
    channel: 'Website' as ChatSession['channel'],
    agent: AGENTS[0],
    brand: '1Tech Academy',
  });
  const [liveIndicator, setLiveIndicator] = useState(false);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [brandView, setBrandView] = useState<string>('1Tech Academy');
  const [addBrandModal, setAddBrandModal] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [socialChannels, setSocialChannels] = useState<string[]>([...DEFAULT_SOCIAL_CHANNELS]);
  const [addChannelModal, setAddChannelModal] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [settings, setSettings] = useState<ChatSettings>({
    autoGreeting: true, chatbot: true, queueManagement: true,
    chatToTicket: true, historyLogging: true, offlineMessages: false,
    unifiedSocialInbox: true,
  });
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string>('');

  const currentUser = crmStore.currentUser;
  const isHeadCS = currentUser.role === 'Head of Customer Support';
  const isAdmin = currentUser.role === 'CRM Admin';
  const canManageAll = isHeadCS || isAdmin;

  // Brand-specific agents are locked to their own brand: the brand dropdown is
  // replaced by a fixed badge and their view is set from the role on every render.
  const fixedBrand = userFixedBrand(currentUser.role);
  const effectiveBrandView = fixedBrand ?? brandView;

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setCurrentUserId(data.user.id);
    });
    setCurrentUserName(currentUser.name || '');
  }, [currentUser.name]);

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  const loadSessions = useCallback(async () => {
    const rows = await fetchChatSessions();
    setSessions(rows.map(rowToSession));
    setLoading(false);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // Subscribe to chat session changes for live indicator
  useEffect(() => {
    const unsub = subscribeToChatSessions(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
      loadSessions();
    });
    return unsub;
  }, [loadSessions]);

  // Subscribe to ticket changes for live indicator
  useEffect(() => {
    const unsub = subscribeToTickets(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
    });
    return unsub;
  }, []);

  // Check if current user can perform actions on a chat session
  function canActOnSession(s: ChatSession): boolean {
    if (canManageAll) return true;
    // Regular support user: only if the chat is assigned to them
    return s.agent === currentUserName;
  }

  async function assignAgent() {
    if (!assignTarget) return;
    
    // Support users can only assign to themselves
    const agentToAssign = canManageAll ? selectedAgent : currentUserName;
    if (!agentToAssign) return;

    const ok = await updateChatSession(assignTarget.id, { agent: agentToAssign, status: 'Active' });
    if (ok) {
      setSessions(ss => ss.map(s => s.id === assignTarget.id ? { ...s, agent: agentToAssign, status: 'Active' } : s));
      addToast(`${assignTarget.visitor} assigned to ${agentToAssign}`);
      // Log activity
      crmStore.addActivity({
        type: 'ticket',
        message: `Live chat ${assignTarget.id} assigned to ${agentToAssign}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'ChatBubbleLeftRightIcon',
        color: 'text-green-500',
        bg: 'bg-green-50',
        department: 'Support',
      });
    }
    setAssignTarget(null);
    setSelectedAgent('');
  }

  async function convertToTicket(s: ChatSession) {
    const ticket = await createTicketFromChat({
      sessionId: s.id,
      visitor: s.visitor,
      channel: s.channel,
      agentName: s.agent,
      brand: s.brand,
    });
    if (!ticket) {
      addToast('Failed to create ticket from chat. Please try again.', 'info');
      return;
    }
    const ticketId = ticket.ticket_number;
    const ok = await updateChatSession(s.id, { converted_to_ticket: true, ticket_id: ticketId });
    if (ok) {
      setSessions(ss => ss.map(x => x.id === s.id ? { ...x, convertedToTicket: true, ticketId } : x));
      addToast(`Chat ${s.id} converted to ticket #${ticketId} — visible in ${s.agent || 'agent'}'s Support Desk`);
      // Log activity for real-time activity log
      crmStore.addActivity({
        type: 'ticket',
        message: `Live chat ${s.id} converted to ticket #${ticketId} — visitor: ${s.visitor}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'TicketIcon',
        color: 'text-orange-500',
        bg: 'bg-orange-50',
        department: 'Support',
      });
    }
  }

  async function closeChat(s: ChatSession) {
    const ok = await updateChatSession(s.id, { status: 'Closed' });
    if (ok) {
      setSessions(ss => ss.map(x => x.id === s.id ? { ...x, status: 'Closed' } : x));
      addToast(`Chat ${s.id} closed`);
      // Log activity
      crmStore.addActivity({
        type: 'ticket',
        message: `Live chat ${s.id} closed — visitor: ${s.visitor}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'XCircleIcon',
        color: 'text-gray-500',
        bg: 'bg-gray-50',
        department: 'Support',
      });
    }
  }

  async function startNewChat(e: React.FormEvent) {
    e.preventDefault();
    if (!newChatForm.visitor.trim()) return;
    const sessionId = `LC${String(Date.now()).slice(-6)}`;
    const startTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

    // Support users can only assign to themselves
    const agentName = canManageAll ? newChatForm.agent : currentUserName;

    const inserted = await insertChatSession({
      session_id: sessionId,
      visitor: newChatForm.visitor,
      channel: newChatForm.channel,
      status: 'Active',
      agent: agentName,
      start_time: startTime,
      duration: '0m',
      messages: 0,
      converted_to_ticket: false,
      ticket_id: null,
      brand: newChatForm.brand,
      created_by: null,
    });

    if (inserted) {
      setSessions(ss => [rowToSession(inserted), ...ss]);
      addToast(`New chat started with ${newChatForm.visitor} on ${newChatForm.channel} for ${newChatForm.brand}`);
      // Log activity
      crmStore.addActivity({
        type: 'ticket',
        message: `New live chat started with ${newChatForm.visitor} on ${newChatForm.channel} — assigned to ${agentName}`,
        actor: currentUser.name,
        time: 'just now',
        icon: 'ChatBubbleLeftRightIcon',
        color: 'text-blue-500',
        bg: 'bg-blue-50',
        department: 'Support',
      });
    } else {
      addToast('Failed to start chat. Please try again.', 'info');
    }
    setNewChatModal(false);
    setNewChatForm({ visitor: '', channel: 'Website', agent: AGENTS[0], brand: effectiveBrandView });
  }

  function toggleSetting(key: keyof ChatSettings) {
    setSettings(prev => {
      const next = { ...prev, [key]: !prev[key] };
      addToast(`${key.replace(/([A-Z])/g, ' $1').trim()} ${next[key] ? 'enabled' : 'disabled'}`);
      return next;
    });
  }

  function handleAddBrand(e: React.FormEvent) {
    e.preventDefault();
    const name = newBrandName.trim();
    if (!name || brands.includes(name)) return;
    setBrands(b => [...b, name]);
    addToast(`Brand "${name}" added`);
    setNewBrandName('');
    setAddBrandModal(false);
  }

  function handleAddChannel(e: React.FormEvent) {
    e.preventDefault();
    const name = newChannelName.trim();
    if (!name || socialChannels.includes(name)) return;
    setSocialChannels(c => [...c, name]);
    addToast(`Channel "${name}" added to Unified Social Inbox`);
    setNewChannelName('');
    setAddChannelModal(false);
  }

  const settingsList: { key: keyof ChatSettings; label: string; description: string }[] = [
    { key: 'autoGreeting', label: 'Automated Greeting', description: 'Send automatic welcome message when visitor opens chat' },
    { key: 'chatbot', label: 'Chatbot Responses', description: 'Enable AI chatbot for initial query handling' },
    { key: 'queueManagement', label: 'Queue Management', description: 'Automatically queue chats when all agents are busy' },
    { key: 'chatToTicket', label: 'Chat-to-Ticket Conversion', description: 'Allow agents to convert chats into support tickets' },
    { key: 'historyLogging', label: 'Chat History Logging', description: 'Store full chat history for QA and future reference' },
    { key: 'offlineMessages', label: 'Offline Message Collection', description: 'Collect messages when no agents are available' },
    { key: 'unifiedSocialInbox', label: 'Unified Social Media Inbox', description: 'Receive and respond to messages from all social platforms in one place' },
  ];

  const brandSessions = sessions.filter(s => s.brand === effectiveBrandView);
  const socialSessions = brandSessions.filter(s => socialChannels.includes(s.channel));

  return (
    <AppLayout currentPath="/live-chat">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand View Dropdown — fixed badge for brand-locked agents */}
        <div className="flex items-center gap-2">
          {fixedBrand ? (
            <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
              fixedBrand === '1Tech Academy'
                ? 'bg-purple-100 text-purple-700 border border-purple-200'
                : 'bg-orange-100 text-orange-700 border border-orange-200'
            }`}>
              <Icon name="BuildingOffice2Icon" size={13} />
              {fixedBrand} Live Chat
            </span>
          ) : (
            <>
              <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
              <div className="relative flex items-center gap-1">
                <select
                  value={brandView}
                  onChange={e => {
                    if (e.target.value === '__add__') {
                      setAddBrandModal(true);
                    } else {
                      setBrandView(e.target.value);
                    }
                  }}
                  className="pl-3 pr-8 py-1.5 rounded-lg border border-border bg-background text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary appearance-none cursor-pointer"
                >
                  {brands.map(brand => (
                    <option key={brand} value={brand}>{brand}</option>
                  ))}
                  <option value="__add__">+ Add Brand</option>
                </select>
                <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2">
                  <svg className="w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Live Chat Platform</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Real-time support on website, app & social media · Customer Care / IT</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setActiveTab('social')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 transition-colors"
            >
              <Icon name="ShareIcon" size={14} className="text-purple-600" />
              <span className="text-xs font-medium text-purple-700">Unified Social Chat</span>
              {socialSessions.filter(s => s.status === 'Active' || s.status === 'Queued').length > 0 && (
                <span className="w-4 h-4 rounded-full bg-purple-600 text-white text-xs flex items-center justify-center">
                  {socialSessions.filter(s => s.status === 'Active' || s.status === 'Queued').length}
                </span>
              )}
            </button>
            <button
              onClick={() => setNewChatModal(true)}
              className="btn-primary text-xs gap-1.5"
            >
              <Icon name="PlusIcon" size={14} />
              Start Chat
            </button>
            <button
              onClick={() => { setChatOnline(o => !o); addToast(chatOnline ? 'Chat set to offline' : 'Chat is now online'); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-colors ${chatOnline ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'}`}
            >
              <span className={`w-2 h-2 rounded-full ${chatOnline ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
              <span className={`text-xs font-medium ${chatOnline ? 'text-green-700' : 'text-gray-600'}`}>{chatOnline ? 'Chat Online' : 'Chat Offline'}</span>
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Active Chats', value: brandSessions.filter(s => s.status === 'Active').length.toString(), icon: 'ChatBubbleLeftRightIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'In Queue', value: brandSessions.filter(s => s.status === 'Queued').length.toString(), icon: 'ClockIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Social Chats', value: socialSessions.filter(s => s.status === 'Active').length.toString(), icon: 'ShareIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Closed Today', value: brandSessions.filter(s => s.status === 'Closed').length.toString(), icon: 'CheckCircleIcon', color: 'bg-gray-50 border-gray-200 text-gray-700' },
          ].map(stat => (
            <div key={stat.label} className={`card border ${stat.color} p-4`}>
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <Icon name={stat.icon as Parameters<typeof Icon>[0]['name']} size={18} />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{stat.label}</p>
                  <p className="text-xl font-bold text-foreground">{stat.value}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="card border border-border">
          <div className="flex border-b border-border px-4 gap-4">
            {(['sessions', 'social', 'settings'] as const).map(tab => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === tab ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                {tab === 'sessions' ? 'All Chat Sessions' : tab === 'social' ? 'Unified Social Inbox' : 'Chat Settings'}
              </button>
            ))}
          </div>

          {activeTab === 'sessions' && (
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-8 text-center text-sm text-muted-foreground">Loading chat sessions...</div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Session</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Visitor</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Channel</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Agent</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Messages</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Duration</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {brandSessions.map(s => {
                      const canAct = canActOnSession(s);
                      return (
                        <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 text-xs text-muted-foreground">{s.id}</td>
                          <td className="px-4 py-3 font-medium text-foreground">{s.visitor}</td>
                          <td className="px-4 py-3">
                            <span className={`badge ${channelColors[s.channel] || 'bg-gray-100 text-gray-700'}`}>{s.channel}</span>
                          </td>
                          <td className="px-4 py-3"><span className={`badge ${statusColors[s.status]}`}>{s.status}</span></td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{s.agent}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-foreground">{s.messages > 0 ? s.messages : '—'}</td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{s.duration}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              {s.status === 'Queued' && canAct && (
                                <button onClick={() => { setAssignTarget(s); setSelectedAgent(AGENTS[0]); }} className="text-xs text-primary hover:underline font-medium">
                                  Assign
                                </button>
                              )}
                              {s.status === 'Queued' && !canAct && (
                                <button onClick={() => { setAssignTarget(s); }} className="text-xs text-primary hover:underline font-medium">
                                  Assign to me
                                </button>
                              )}
                              {(s.status === 'Active' || s.status === 'Bot') && !s.convertedToTicket && canAct && (
                                <button onClick={() => convertToTicket(s)} className="p-1.5 rounded hover:bg-orange-50 transition-colors" title="Convert to Ticket">
                                  <Icon name="TicketIcon" size={14} className="text-orange-600" />
                                </button>
                              )}
                              {(s.status === 'Active' || s.status === 'Bot' || s.status === 'Queued') && canAct && (
                                <button onClick={() => closeChat(s)} className="p-1.5 rounded hover:bg-gray-100 transition-colors" title="Close Chat">
                                  <Icon name="XCircleIcon" size={14} className="text-muted-foreground hover:text-foreground" />
                                </button>
                              )}
                              {s.convertedToTicket && <span className="badge bg-orange-100 text-orange-700 text-xs">#{s.ticketId}</span>}
                              {!canAct && s.status !== 'Closed' && !s.convertedToTicket && (
                                <span className="text-xs text-muted-foreground italic">Not assigned to you</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {brandSessions.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No chat sessions for {effectiveBrandView}</td></tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'social' && (
            <div className="p-6">
              <div className="flex items-center gap-3 mb-5 p-4 rounded-lg bg-purple-50 border border-purple-200">
                <Icon name="ShareIcon" size={20} className="text-purple-600" />
                <div>
                  <p className="text-sm font-semibold text-purple-800">Unified Social Media Chat</p>
                  <p className="text-xs text-purple-600">See and respond to messages from Qwikkie App, 1Tech Academy LMS, WhatsApp and other connected platforms in one place.</p>
                </div>
              </div>

              <div className="flex items-center gap-2 mb-4 flex-wrap">
                {socialChannels.map(ch => {
                  const count = brandSessions.filter(s => s.channel === ch && (s.status === 'Active' || s.status === 'Queued')).length;
                  return (
                    <span key={ch} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${channelColors[ch] || 'bg-gray-100 text-gray-700'} border-current/20`}>
                      {ch}
                      {count > 0 && <span className="w-4 h-4 rounded-full bg-current/20 flex items-center justify-center text-xs">{count}</span>}
                    </span>
                  );
                })}
                <button
                  onClick={() => setAddChannelModal(true)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
                >
                  <Icon name="PlusIcon" size={12} />
                  Add Website
                </button>
              </div>

              <div className="space-y-3">
                {socialSessions.length === 0 && (
                  <div className="p-8 text-center text-sm text-muted-foreground">No social media chats for {effectiveBrandView} at the moment</div>
                )}
                {socialSessions.map(s => {
                  const canAct = canActOnSession(s);
                  return (
                    <div key={s.id} className={`flex items-start gap-3 p-4 rounded-lg border transition-colors hover:bg-muted/30 ${s.status === 'Active' || s.status === 'Queued' ? 'border-primary/30 bg-primary/5' : 'border-border'}`}>
                      <span className={`badge flex-shrink-0 ${channelColors[s.channel] || 'bg-gray-100 text-gray-700'}`}>{s.channel}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm font-semibold text-foreground">{s.visitor}</span>
                          <span className={`badge text-xs ${statusColors[s.status]}`}>{s.status}</span>
                          <span className="ml-auto text-xs text-muted-foreground">{s.startTime} · {s.duration}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">Agent: {s.agent} · {s.messages} messages</p>
                        {s.convertedToTicket && <p className="text-xs text-orange-600 mt-0.5">Linked to ticket #{s.ticketId}</p>}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {s.status === 'Queued' && canAct && (
                          <button onClick={() => { setAssignTarget(s); setSelectedAgent(AGENTS[0]); }} className="text-xs text-primary hover:underline font-medium">
                            Assign
                          </button>
                        )}
                        {s.status === 'Queued' && !canAct && (
                          <button onClick={() => { setAssignTarget(s); }} className="text-xs text-primary hover:underline font-medium">
                            Assign to me
                          </button>
                        )}
                        {s.status === 'Active' && !s.convertedToTicket && canAct && (
                          <button onClick={() => convertToTicket(s)} className="p-1.5 rounded hover:bg-orange-50 transition-colors" title="Convert to Ticket">
                            <Icon name="TicketIcon" size={14} className="text-orange-600" />
                          </button>
                        )}
                        {(s.status === 'Active' || s.status === 'Queued') && canAct && (
                          <button onClick={() => closeChat(s)} className="p-1.5 rounded hover:bg-gray-100 transition-colors" title="Close">
                            <Icon name="XCircleIcon" size={14} className="text-muted-foreground" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-border">
                <button onClick={() => setNewChatModal(true)} className="btn-primary text-xs gap-1.5">
                  <Icon name="PlusIcon" size={14} />
                  Start New Social Chat
                </button>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="p-6 space-y-4">
              {settingsList.map(setting => (
                <div key={setting.key} className="flex items-center justify-between p-4 border border-border rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-foreground">{setting.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{setting.description}</p>
                  </div>
                  <button
                    onClick={() => toggleSetting(setting.key)}
                    className={`w-10 h-5 rounded-full flex items-center px-0.5 transition-colors ${settings[setting.key] ? 'bg-primary justify-end' : 'bg-muted justify-start'}`}
                  >
                    <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Assign Agent Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Assign Agent</h3>
              <button onClick={() => setAssignTarget(null)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">Assign <span className="font-semibold">{assignTarget.visitor}</span> to an agent:</p>
            {canManageAll ? (
              <select value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary mb-4">
                {AGENTS.map(a => <option key={a}>{a}</option>)}
              </select>
            ) : (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 mb-4">
                <p className="text-xs text-blue-700">This chat will be assigned to <span className="font-semibold">{currentUserName}</span> (yourself).</p>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setAssignTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button onClick={assignAgent} className="btn-primary text-xs">Assign</button>
            </div>
          </div>
        </div>
      )}

      {/* Start New Chat Modal */}
      {newChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Start New Chat</h3>
              <button onClick={() => setNewChatModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <form onSubmit={startNewChat} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                {fixedBrand ? (
                  <div className="w-full px-3 py-2 text-sm font-semibold rounded-lg bg-muted border border-border text-foreground">{fixedBrand}</div>
                ) : (
                  <select
                    value={newChatForm.brand}
                    onChange={e => setNewChatForm(f => ({ ...f, brand: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    {brands.map(brand => <option key={brand} value={brand}>{brand}</option>)}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Visitor / Customer Name *</label>
                <input required value={newChatForm.visitor} onChange={e => setNewChatForm(f => ({ ...f, visitor: e.target.value }))}
                  placeholder="e.g. Emeka Obi"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Channel</label>
                <select value={newChatForm.channel} onChange={e => setNewChatForm(f => ({ ...f, channel: e.target.value as ChatSession['channel'] }))}
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  {['Qwikkie App', '1Tech Academy LMS', 'WhatsApp', 'Website', 'App', 'Facebook', 'Instagram', 'X', 'LinkedIn'].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              {canManageAll && (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Assign Agent</label>
                  <select value={newChatForm.agent} onChange={e => setNewChatForm(f => ({ ...f, agent: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {AGENTS.map(a => <option key={a}>{a}</option>)}
                  </select>
                </div>
              )}
              {!canManageAll && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                  <p className="text-xs text-blue-700">Chat will be assigned to <span className="font-semibold">{currentUserName}</span> (yourself).</p>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNewChatModal(false)} className="btn-secondary text-xs">Cancel</button>
                <button type="submit" className="btn-primary text-xs">Start Chat</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Brand Modal */}
      {addBrandModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Add New Brand</h3>
              <button onClick={() => { setAddBrandModal(false); setNewBrandName(''); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <form onSubmit={handleAddBrand} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand Name *</label>
                <input
                  required
                  value={newBrandName}
                  onChange={e => setNewBrandName(e.target.value)}
                  placeholder="e.g. My New Brand"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setAddBrandModal(false); setNewBrandName(''); }} className="btn-secondary text-xs">Cancel</button>
                <button type="submit" className="btn-primary text-xs">Add Brand</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Channel Modal */}
      {addChannelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">Add Website / Channel</h3>
              <button onClick={() => { setAddChannelModal(false); setNewChannelName(''); }} className="p-1.5 rounded hover:bg-muted transition-colors">
                <Icon name="XMarkIcon" size={16} />
              </button>
            </div>
            <p className="text-xs text-muted-foreground mb-3">Add a new website or platform to the Unified Social Inbox.</p>
            <form onSubmit={handleAddChannel} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Website / Channel Name *</label>
                <input
                  required
                  value={newChannelName}
                  onChange={e => setNewChannelName(e.target.value)}
                  placeholder="e.g. TikTok, Telegram, My Portal"
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setAddChannelModal(false); setNewChannelName(''); }} className="btn-secondary text-xs">Cancel</button>
                <button type="submit" className="btn-primary text-xs">Add Channel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
