'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { createClient } from '@/lib/supabase/client';

type BrandView = string;
type TaskStatus = 'Backlog' | 'In Progress' | 'Completed' | 'Overdue';
type TaskPriority = 'Low' | 'Medium' | 'High' | 'Critical';

interface Task {
  id: string;
  title: string;
  assignee: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  notes: string;
}

interface Section {
  id: string;
  name: string;
  tasks: Task[];
}

interface Project {
  id: string;
  title: string;
  body: string;
  brand: string;
  source: 'Survey Feedback' | 'PageSense' | 'Support Ticket' | 'Analytics' | 'Management';
  assignedTo: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Backlog' | 'In Progress' | 'Review' | 'Completed' | 'Overdue';
  startDate: string;
  dueDate: string;
  subtasks: string[];
  sections: Section[];
}

const taskStatusColors: Record<TaskStatus, string> = {
  Backlog: 'bg-blue-100 text-blue-700 border-blue-200',
  'In Progress': 'bg-yellow-100 text-yellow-700 border-yellow-200',
  Completed: 'bg-green-100 text-green-700 border-green-200',
  Overdue: 'bg-red-100 text-red-700 border-red-200',
};

const taskStatusDot: Record<TaskStatus, string> = {
  Backlog: 'bg-blue-500',
  'In Progress': 'bg-yellow-500',
  Completed: 'bg-green-500',
  Overdue: 'bg-red-500',
};

const priorityColors: Record<string, string> = {
  Low: 'bg-gray-100 text-gray-600',
  Medium: 'bg-blue-100 text-blue-700',
  High: 'bg-amber-100 text-amber-700',
  Critical: 'bg-red-100 text-red-700',
};

const statusColors: Record<string, string> = {
  Backlog: 'bg-blue-100 text-blue-700',
  'In Progress': 'bg-yellow-100 text-yellow-700',
  Review: 'bg-purple-100 text-purple-700',
  Completed: 'bg-green-100 text-green-700',
  Overdue: 'bg-red-100 text-red-700',
};

const SOURCES: Project['source'][] = ['Survey Feedback', 'PageSense', 'Support Ticket', 'Analytics', 'Management'];
const PRIORITIES: Project['priority'][] = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES: Project['status'][] = ['Backlog', 'In Progress', 'Review', 'Completed', 'Overdue'];
const TASK_STATUSES: TaskStatus[] = ['Backlog', 'In Progress', 'Completed', 'Overdue'];
const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Critical'];
const ASSIGNEES = ['Customer Care', 'IT / Marketing', 'Digital Marketing', 'IT Team', 'IT / Analytics', 'Marketing', 'Operations'];
const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];

function BrandDropdown({ brands, value, onChange, onAddBrand }: { brands: string[]; value: string; onChange: (b: string) => void; onAddBrand: (b: string) => void }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newBrand, setNewBrand] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleAdd() {
    if (newBrand.trim()) {
      onAddBrand(newBrand.trim());
      onChange(newBrand.trim());
      setNewBrand('');
      setAdding(false);
      setOpen(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-2 px-3 py-2 text-sm font-medium bg-card border border-border rounded-lg hover:bg-muted transition-colors min-w-[160px] justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-primary" />
          <span>{value}</span>
        </div>
        <Icon name="ChevronDownIcon" size={14} className="text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-52 bg-card border border-border rounded-xl shadow-lg z-30 overflow-hidden">
          <div className="p-1">
            {brands.map(b => (
              <button key={b} onClick={() => { onChange(b); setOpen(false); }} className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors ${value === b ? 'bg-primary/10 text-primary font-medium' : 'hover:bg-muted text-foreground'}`}>
                <div className={`w-2 h-2 rounded-full ${value === b ? 'bg-primary' : 'bg-muted-foreground'}`} />
                {b}
                {value === b && <Icon name="CheckIcon" size={14} className="ml-auto text-primary" />}
              </button>
            ))}
          </div>
          <div className="border-t border-border p-1">
            {adding ? (
              <div className="px-2 py-1.5 flex gap-1.5">
                <input autoFocus value={newBrand} onChange={e => setNewBrand(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleAdd(); if (e.key === 'Escape') setAdding(false); }} placeholder="Brand name..." className="flex-1 text-xs px-2 py-1 border border-border rounded bg-background focus:outline-none focus:ring-1 focus:ring-primary" />
                <button onClick={handleAdd} className="text-xs px-2 py-1 bg-primary text-white rounded hover:bg-primary/90">Add</button>
              </div>
            ) : (
              <button onClick={() => setAdding(true)} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-primary hover:bg-primary/5 rounded-lg transition-colors">
                <Icon name="PlusIcon" size={14} />
                Add Brand
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function mapRow(p: any): Project {
  return {
    id: p.id,
    title: p.title,
    body: p.body || '',
    brand: (p.brand as string) || '1Tech Academy',
    source: p.source || 'Management',
    assignedTo: p.assigned_to || 'Customer Care',
    priority: p.priority || 'Medium',
    status: p.status || 'Backlog',
    startDate: p.start_date || '',
    dueDate: p.due_date || '',
    subtasks: p.subdivisions || [],
    sections: [],
  };
}

interface Toast { id: number; msg: string; type: 'success' | 'info' }

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterPriority, setFilterPriority] = useState('All');
  const [brandView, setBrandView] = useState('1Tech Academy');
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [expandedProject, setExpandedProject] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Task management state
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskProjectId, setTaskProjectId] = useState<string | null>(null);
  const [taskSectionId, setTaskSectionId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [taskForm, setTaskForm] = useState({ title: '', assignee: '', priority: 'Medium' as TaskPriority, status: 'Backlog' as TaskStatus, dueDate: '', notes: '' });

  // Section management
  const [showSectionModal, setShowSectionModal] = useState(false);
  const [sectionProjectId, setSectionProjectId] = useState<string | null>(null);
  const [sectionName, setSectionName] = useState('');

  const [form, setForm] = useState({
    title: '', body: '', brand: '1Tech Academy', source: 'Management' as Project['source'], assignedTo: 'Customer Care',
    priority: 'Medium' as Project['priority'],
    status: 'Backlog' as Project['status'], startDate: '', dueDate: '',
    subtasks: [] as string[],
    newSubtask: '',
  });

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  function handleAddBrand(b: string) {
    if (!brands.includes(b)) setBrands(prev => [...prev, b]);
  }

  const loadProjects = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
      if (error) { setProjects([]); } else { setProjects((data || []).map(mapRow)); }
    } catch { setProjects([]); } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    loadProjects();
    const supabase = createClient();
    const channel = supabase.channel('projects-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, (payload) => {
        if (payload.eventType === 'INSERT') setProjects(prev => [mapRow(payload.new), ...prev]);
        else if (payload.eventType === 'UPDATE') setProjects(prev => prev.map(p => p.id === payload.new.id ? { ...mapRow(payload.new), sections: p.sections } : p));
        else if (payload.eventType === 'DELETE') setProjects(prev => prev.filter(p => p.id !== payload.old.id));
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadProjects]);

  function openCreate() {
    setEditTarget(null);
    setForm({ title: '', body: '', brand: brandView, source: 'Management', assignedTo: 'Customer Care', priority: 'Medium', status: 'Backlog', startDate: '', dueDate: '', subtasks: [], newSubtask: '' });
    setShowProjectModal(true);
  }

  function openEdit(p: Project) {
    setEditTarget(p);
    setForm({ title: p.title, body: p.body, brand: p.brand, source: p.source, assignedTo: p.assignedTo, priority: p.priority, status: p.status, startDate: p.startDate || '', dueDate: p.dueDate, subtasks: p.subtasks || [], newSubtask: '' });
    setShowProjectModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (editTarget) {
        const { error } = await supabase.from('projects').update({ title: form.title, source: form.source, assigned_to: form.assignedTo, priority: form.priority, status: form.status, due_date: form.dueDate || null, brand: form.brand, subdivisions: form.subtasks, updated_at: new Date().toISOString() }).eq('id', editTarget.id);
        if (error) { addToast('Failed to update project.', 'info'); return; }
        setProjects(prev => prev.map(p => p.id === editTarget.id ? { ...p, title: form.title, body: form.body, brand: form.brand, source: form.source, assignedTo: form.assignedTo, priority: form.priority, status: form.status, startDate: form.startDate, dueDate: form.dueDate, subtasks: form.subtasks } : p));
        addToast('Project updated');
      } else {
        const { data: inserted, error } = await supabase.from('projects').insert({ title: form.title, source: form.source, assigned_to: form.assignedTo, priority: form.priority, status: form.status, due_date: form.dueDate || null, brand: form.brand, subdivisions: form.subtasks, created_by: user?.id || null }).select().single();
        if (error) { addToast('Failed to create project.', 'info'); return; }
        if (inserted) {
          setProjects(prev => [{ ...mapRow(inserted), body: form.body, startDate: form.startDate, subtasks: form.subtasks, sections: [] }, ...prev.filter(p => p.id !== inserted.id)]);
        }
        addToast(`Project "${form.title}" created`);
      }
    } catch { addToast('An unexpected error occurred.', 'info'); return; }
    setShowProjectModal(false);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const supabase = createClient();
      await supabase.from('projects').delete().eq('id', deleteTarget.id);
    } catch { /* ignore */ }
    addToast('Project deleted', 'info');
    setDeleteTarget(null);
  }

  async function updateStatus(p: Project, status: Project['status']) {
    try {
      const supabase = createClient();
      await supabase.from('projects').update({ status, updated_at: new Date().toISOString() }).eq('id', p.id);
    } catch { /* ignore */ }
    addToast(`Project moved to ${status}`);
  }

  // Section management
  function openAddSection(projectId: string) {
    setSectionProjectId(projectId);
    setSectionName('');
    setShowSectionModal(true);
  }

  function handleAddSection() {
    if (!sectionName.trim() || !sectionProjectId) return;
    const newSection: Section = { id: `sec-${Date.now()}`, name: sectionName.trim(), tasks: [] };
    setProjects(prev => prev.map(p => p.id === sectionProjectId ? { ...p, sections: [...p.sections, newSection] } : p));
    setShowSectionModal(false);
    addToast(`Section "${sectionName}" added`);
  }

  function deleteSection(projectId: string, sectionId: string) {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, sections: p.sections.filter(s => s.id !== sectionId) } : p));
    addToast('Section removed', 'info');
  }

  // Task management
  function openAddTask(projectId: string, sectionId: string) {
    setTaskProjectId(projectId);
    setTaskSectionId(sectionId);
    setEditTask(null);
    setTaskForm({ title: '', assignee: '', priority: 'Medium', status: 'Backlog', dueDate: '', notes: '' });
    setShowTaskModal(true);
  }

  function openEditTask(projectId: string, sectionId: string, task: Task) {
    setTaskProjectId(projectId);
    setTaskSectionId(sectionId);
    setEditTask(task);
    setTaskForm({ title: task.title, assignee: task.assignee, priority: task.priority, status: task.status, dueDate: task.dueDate, notes: task.notes });
    setShowTaskModal(true);
  }

  function handleSaveTask() {
    if (!taskForm.title.trim() || !taskProjectId || !taskSectionId) return;
    setProjects(prev => prev.map(p => {
      if (p.id !== taskProjectId) return p;
      return {
        ...p,
        sections: p.sections.map(s => {
          if (s.id !== taskSectionId) return s;
          if (editTask) {
            return { ...s, tasks: s.tasks.map(t => t.id === editTask.id ? { ...t, ...taskForm } : t) };
          } else {
            const newTask: Task = { id: `task-${Date.now()}`, ...taskForm };
            return { ...s, tasks: [...s.tasks, newTask] };
          }
        }),
      };
    }));
    addToast(editTask ? 'Task updated' : 'Task added');
    setShowTaskModal(false);
  }

  function deleteTask(projectId: string, sectionId: string, taskId: string) {
    setProjects(prev => prev.map(p => p.id !== projectId ? p : {
      ...p,
      sections: p.sections.map(s => s.id !== sectionId ? s : { ...s, tasks: s.tasks.filter(t => t.id !== taskId) }),
    }));
    addToast('Task removed', 'info');
  }

  function updateTaskStatus(projectId: string, sectionId: string, taskId: string, status: TaskStatus) {
    setProjects(prev => prev.map(p => p.id !== projectId ? p : {
      ...p,
      sections: p.sections.map(s => s.id !== sectionId ? s : { ...s, tasks: s.tasks.map(t => t.id === taskId ? { ...t, status } : t) }),
    }));
  }

  const filtered = projects.filter(p => {
    const matchSearch = p.title.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || p.status === filterStatus;
    const matchPriority = filterPriority === 'All' || p.priority === filterPriority;
    const matchBrand = p.brand === brandView;
    return matchSearch && matchStatus && matchPriority && matchBrand;
  });

  return (
    <AppLayout currentPath="/projects">
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : 'bg-blue-600'}`}>{t.msg}</div>
        ))}
      </div>

      <div className="space-y-6 fade-in p-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Projects</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Manage projects and tasks · {brandView}</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <BrandDropdown brands={brands} value={brandView} onChange={setBrandView} onAddBrand={handleAddBrand} />
            <button onClick={openCreate} className="btn-primary text-xs gap-1.5 flex items-center">
              <Icon name="PlusIcon" size={15} />
              New Project
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Projects', value: filtered.length.toString(), icon: 'FolderIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'In Progress', value: filtered.filter(p => p.status === 'In Progress').length.toString(), icon: 'ArrowPathIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
            { label: 'Completed', value: filtered.filter(p => p.status === 'Completed').length.toString(), icon: 'CheckCircleIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Overdue', value: filtered.filter(p => p.status === 'Overdue').length.toString(), icon: 'ExclamationCircleIcon', color: 'bg-red-50 border-red-200 text-red-700' },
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

        {/* Filters */}
        <div className="card border border-border">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-foreground">All Projects — {brandView}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)} className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Priority</option>
                {PRIORITIES.map(p => <option key={p}>{p}</option>)}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search projects..." value={search} onChange={e => setSearch(e.target.value)} className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading projects...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No projects found for {brandView}</div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(p => (
                <div key={p.id}>
                  {/* Project Row */}
                  <div className="px-4 py-3 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center gap-3">
                      <button onClick={() => setExpandedProject(expandedProject === p.id ? null : p.id)} className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground">
                        <Icon name={expandedProject === p.id ? 'ChevronDownIcon' : 'ChevronRightIcon'} size={14} />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-foreground text-sm">{p.title}</span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[p.priority]}`}>{p.priority}</span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[p.status]}`}>{p.status}</span>
                        </div>
                        {p.body && (
                          <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-lg">{p.body}</p>
                        )}
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span>{p.assignedTo}</span>
                          {p.dueDate && <><span>·</span><span>Due {p.dueDate}</span></>}
                          {p.subtasks.length > 0 && <><span>·</span><span>{p.subtasks.length} subtask{p.subtasks.length !== 1 ? 's' : ''}</span></>}
                          <span>·</span>
                          <span>{p.sections.reduce((a, s) => a + s.tasks.length, 0)} tasks</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select value={p.status} onChange={e => updateStatus(p, e.target.value as Project['status'])} className={`text-xs font-medium px-2 py-0.5 rounded-full border-0 cursor-pointer focus:outline-none ${statusColors[p.status]}`}>
                          {STATUSES.map(s => <option key={s}>{s}</option>)}
                        </select>
                        <button onClick={() => openEdit(p)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                          <Icon name="PencilIcon" size={14} />
                        </button>
                        <button onClick={() => setDeleteTarget(p)} className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                          <Icon name="TrashIcon" size={14} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded: Subtasks + Sections + Tasks */}
                  {expandedProject === p.id && (
                    <div className="bg-muted/20 border-t border-border px-4 py-4 space-y-4">
                      {/* Subtasks */}
                      {p.subtasks.length > 0 && (
                        <div className="bg-card border border-border rounded-xl p-4">
                          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Subtasks</h4>
                          <div className="flex flex-wrap gap-2">
                            {p.subtasks.map((sub, idx) => (
                              <span key={idx} className="px-2.5 py-1 bg-primary/10 text-primary text-xs rounded-full font-medium">{sub}</span>
                            ))}
                          </div>
                        </div>
                      )}
                      {p.sections.length === 0 && (
                        <p className="text-xs text-muted-foreground italic">No sections yet. Add a section to start creating tasks.</p>
                      )}
                      {p.sections.map(section => (
                        <div key={section.id} className="bg-card border border-border rounded-xl overflow-hidden">
                          {/* Section Header */}
                          <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40 border-b border-border">
                            <span className="text-sm font-semibold text-foreground">{section.name}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-muted-foreground">{section.tasks.length} tasks</span>
                              <button onClick={() => openAddTask(p.id, section.id)} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors px-2 py-1 rounded hover:bg-primary/5">
                                <Icon name="PlusIcon" size={12} />
                                Add Task
                              </button>
                              <button onClick={() => deleteSection(p.id, section.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-500 transition-colors">
                                <Icon name="TrashIcon" size={13} />
                              </button>
                            </div>
                          </div>
                          {/* Tasks */}
                          {section.tasks.length === 0 ? (
                            <div className="px-4 py-3 text-xs text-muted-foreground italic">No tasks in this section.</div>
                          ) : (
                            <div className="divide-y divide-border">
                              {section.tasks.map(task => (
                                <div key={task.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors group">
                                  <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${taskStatusDot[task.status]}`} />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm text-foreground font-medium truncate">{task.title}</p>
                                    <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                                      {task.assignee && <span>{task.assignee}</span>}
                                      {task.dueDate && <><span>·</span><span>Due {task.dueDate}</span></>}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${taskStatusColors[task.status]}`}>{task.status}</span>
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${priorityColors[task.priority]}`}>{task.priority}</span>
                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                      <button onClick={() => openEditTask(p.id, section.id, task)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
                                        <Icon name="PencilIcon" size={13} />
                                      </button>
                                      <button onClick={() => deleteTask(p.id, section.id, task.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-500 transition-colors">
                                        <Icon name="TrashIcon" size={13} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                      {/* Add Section Button */}
                      <button onClick={() => openAddSection(p.id)} className="flex items-center gap-2 text-sm text-primary hover:text-primary/80 transition-colors px-3 py-2 rounded-lg hover:bg-primary/5 border border-dashed border-primary/30 w-full justify-center">
                        <Icon name="PlusIcon" size={15} />
                        Add Section
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Project Create/Edit Modal */}
      {showProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg mx-4 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-foreground">{editTarget ? 'Edit Project' : 'New Project'}</h2>
              <button onClick={() => setShowProjectModal(false)} className="p-1.5 rounded hover:bg-muted transition-colors"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              {/* Brand */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Brand *</label>
                <select value={form.brand} onChange={e => setForm(f => ({ ...f, brand: e.target.value }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  {brands.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              {/* Project Title */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Project Title *</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Improve onboarding flow" className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              {/* Body */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Body</label>
                <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} rows={3} placeholder="Describe the project goals, context, or details..." className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
              </div>
              {/* Sub Tasks */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Sub Tasks</label>
                <div className="flex gap-2 mb-2">
                  <input
                    value={form.newSubtask}
                    onChange={e => setForm(f => ({ ...f, newSubtask: e.target.value }))}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (form.newSubtask.trim() && !form.subtasks.includes(form.newSubtask.trim())) {
                          setForm(f => ({ ...f, subtasks: [...f.subtasks, f.newSubtask.trim()], newSubtask: '' }));
                        }
                      }
                    }}
                    placeholder="Type a sub task and press Enter"
                    className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (form.newSubtask.trim() && !form.subtasks.includes(form.newSubtask.trim())) {
                        setForm(f => ({ ...f, subtasks: [...f.subtasks, f.newSubtask.trim()], newSubtask: '' }));
                      }
                    }}
                    className="px-3 py-2 text-sm bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors"
                  >
                    Add
                  </button>
                </div>
                {form.subtasks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {form.subtasks.map((sub, idx) => (
                      <span key={idx} className="flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary text-xs rounded-full font-medium">
                        {sub}
                        <button
                          type="button"
                          onClick={() => setForm(f => ({ ...f, subtasks: f.subtasks.filter((_, i) => i !== idx) }))}
                          className="hover:text-red-500 transition-colors ml-0.5"
                        >
                          <Icon name="XMarkIcon" size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-xs text-muted-foreground mt-1">Add as many sub tasks as needed</p>
              </div>
              {/* Source & Priority */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Source</label>
                  <select value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value as Project['source'] }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {SOURCES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Priority</label>
                  <select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as Project['priority'] }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              {/* Assigned To */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Assigned To</label>
                <select value={form.assignedTo} onChange={e => setForm(f => ({ ...f, assignedTo: e.target.value }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                  {ASSIGNEES.map(a => <option key={a}>{a}</option>)}
                </select>
              </div>
              {/* Status — colour coded */}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                <div className="grid grid-cols-5 gap-2">
                  {STATUSES.map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, status: s }))}
                      className={`px-2 py-2 rounded-lg text-xs font-medium border-2 transition-all text-center ${form.status === s ? 'border-current shadow-sm scale-105' : 'border-transparent opacity-70 hover:opacity-100'} ${statusColors[s]}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
              {/* Start Date & Due Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Start Date</label>
                  <input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Due Date</label>
                  <input type="date" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowProjectModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
                <button type="submit" className="flex-1 btn-primary text-sm">{editTarget ? 'Update' : 'Create Project'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Section Modal */}
      {showSectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-foreground">Add Section</h2>
              <button onClick={() => setShowSectionModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Section Name *</label>
              <input autoFocus value={sectionName} onChange={e => setSectionName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleAddSection(); }} placeholder="e.g. Design, Development, QA" className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowSectionModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleAddSection} className="flex-1 btn-primary text-sm">Add Section</button>
            </div>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-foreground">{editTask ? 'Edit Task' : 'Add Task'}</h2>
              <button onClick={() => setShowTaskModal(false)} className="p-1.5 rounded hover:bg-muted"><Icon name="XMarkIcon" size={18} /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Task Title *</label>
                <input value={taskForm.title} onChange={e => setTaskForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Design homepage mockup" className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Status</label>
                  <select value={taskForm.status} onChange={e => setTaskForm(f => ({ ...f, status: e.target.value as TaskStatus }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {TASK_STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <div className={`w-2.5 h-2.5 rounded-full ${taskStatusDot[taskForm.status]}`} />
                    <span className="text-xs text-muted-foreground">{taskForm.status === 'Backlog' ? 'Blue' : taskForm.status === 'In Progress' ? 'Yellow' : taskForm.status === 'Completed' ? 'Green' : 'Red'}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Priority</label>
                  <select value={taskForm.priority} onChange={e => setTaskForm(f => ({ ...f, priority: e.target.value as TaskPriority }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
                    {TASK_PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Assignee</label>
                  <input value={taskForm.assignee} onChange={e => setTaskForm(f => ({ ...f, assignee: e.target.value }))} placeholder="Name or team" className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Due Date</label>
                  <input type="date" value={taskForm.dueDate} onChange={e => setTaskForm(f => ({ ...f, dueDate: e.target.value }))} className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Notes</label>
                <textarea value={taskForm.notes} onChange={e => setTaskForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Additional notes..." className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
              </div>
              {/* Colour coding legend */}
              <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg">
                <span className="text-xs font-medium text-muted-foreground">Colour coding:</span>
                {[{ s: 'Backlog', c: 'bg-blue-500', l: 'Blue' }, { s: 'In Progress', c: 'bg-yellow-500', l: 'Yellow' }, { s: 'Completed', c: 'bg-green-500', l: 'Green' }, { s: 'Overdue', c: 'bg-red-500', l: 'Red' }].map(x => (
                  <div key={x.s} className="flex items-center gap-1">
                    <div className={`w-2 h-2 rounded-full ${x.c}`} />
                    <span className="text-xs text-muted-foreground">{x.l}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setShowTaskModal(false)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleSaveTask} className="flex-1 btn-primary text-sm">{editTask ? 'Update Task' : 'Add Task'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Delete Project</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to delete <strong>{deleteTarget.title}</strong>?</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)} className="flex-1 btn-secondary text-sm">Cancel</button>
              <button onClick={handleDelete} className="flex-1 bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">Delete</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
