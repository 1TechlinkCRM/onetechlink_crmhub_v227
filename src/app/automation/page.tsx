'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

type BrandView = string;

// ── Node types ──────────────────────────────────────────────────────────────
type NodeType = 'trigger' | 'condition' | 'action' | 'delay' | 'followup';

interface WorkflowNode {
  id: string;
  type: NodeType;
  label: string;
  config: Record<string, string>;
}

interface Workflow {
  id: string;
  name: string;
  trigger: string;
  status: 'Active' | 'Paused' | 'Draft';
  enrolled: number;
  completed: number;
  conversionRate: number;
  lastTriggered: string;
  createdAt: string;
  createdBy: string;
  nodes: WorkflowNode[];
  brand: BrandView;
  body: string;
}

// ── Constants ────────────────────────────────────────────────────────────────
const TRIGGERS = ['Lead Created', 'Course Enrolled', 'Course Completed', 'Ticket Closed', 'Vendor Verified', '30 Days Inactive', 'Manual Trigger', 'Form Submitted', 'Purchase Made'];
const STATUSES: Workflow['status'][] = ['Active', 'Paused', 'Draft'];
const BRANDS: BrandView[] = ['1Tech Academy', 'Qwikkie'];
const DEFAULT_BRANDS = ['1Tech Academy', 'Qwikkie'];
const STORAGE_KEY = 'crm_automation_workflows_v2';

const NODE_PALETTE: { type: NodeType; label: string; icon: string; color: string; bg: string; border: string; description: string }[] = [
  { type: 'trigger', label: 'Trigger', icon: 'BoltIcon', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-300', description: 'What starts this workflow' },
  { type: 'condition', label: 'Condition', icon: 'AdjustmentsHorizontalIcon', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-300', description: 'Branch based on criteria' },
  { type: 'action', label: 'Action', icon: 'EnvelopeIcon', color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-300', description: 'Send email, SMS, tag contact' },
  { type: 'delay', label: 'Delay', icon: 'ClockIcon', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-300', description: 'Wait before next step' },
  { type: 'followup', label: 'Follow-up', icon: 'ArrowPathIcon', color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-300', description: 'Repeat or follow-up action' },
];

const NODE_DEFAULTS: Record<NodeType, { label: string; config: Record<string, string> }> = {
  trigger: { label: 'Lead Created', config: { event: 'Lead Created' } },
  condition: { label: 'Check Tag', config: { field: 'Tag', operator: 'contains', value: '' } },
  action: { label: 'Send Email', config: { type: 'Send Email', subject: '', body: '' } },
  delay: { label: 'Wait 2 Days', config: { amount: '2', unit: 'Days' } },
  followup: { label: 'Send Follow-up SMS', config: { type: 'Send SMS', message: '' } },
};

const ACTION_TYPES = ['Send Email', 'Send SMS', 'Add Tag', 'Remove Tag', 'Notify Agent', 'Add to Segment', 'Update Contact Field'];
const CONDITION_FIELDS = ['Tag', 'Email', 'Subscription Status', 'Source', 'Last Activity'];
const CONDITION_OPERATORS = ['contains', 'equals', 'does not contain', 'is empty', 'is not empty'];
const DELAY_UNITS = ['Minutes', 'Hours', 'Days', 'Weeks'];
const FOLLOWUP_TYPES = ['Send SMS', 'Send Email', 'Re-enroll in Workflow', 'Notify Agent'];

const statusColors: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Paused: 'bg-amber-100 text-amber-700',
  Draft: 'bg-gray-100 text-gray-600',
};

function makeNodeId() { return `node_${Date.now()}_${Math.floor(Math.random() * 1000)}`; }

function defaultNodes(trigger: string): WorkflowNode[] {
  return [{ id: makeNodeId(), type: 'trigger', label: trigger, config: { event: trigger } }];
}

const initialWorkflows: Workflow[] = [];

interface Toast { id: number; msg: string; type: 'success' | 'info' | 'error' }

// ── Brand Dropdown ────────────────────────────────────────────────────────────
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

// ── Node Card ─────────────────────────────────────────────────────────────────
function NodeCard({ node, index, isSelected, onSelect, onDelete, onMoveUp, onMoveDown, isFirst, isLast }: {
  node: WorkflowNode;
  index: number;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const palette = NODE_PALETTE.find(p => p.type === node.type)!;

  return (
    <div className="flex flex-col items-center">
      {/* Connector line above (except first) */}
      {!isFirst && (
        <div className="flex flex-col items-center">
          <div className="w-0.5 h-5 bg-border" />
          <div className="w-2 h-2 rounded-full bg-border" />
          <div className="w-0.5 h-5 bg-border" />
        </div>
      )}

      {/* Node */}
      <div
        onClick={onSelect}
        className={`w-full max-w-sm cursor-pointer rounded-xl border-2 transition-all ${isSelected ? `${palette.border} shadow-md` : 'border-border hover:border-muted-foreground/40'} ${palette.bg}`}
      >
        <div className="flex items-center gap-3 px-4 py-3">
          {/* Step number */}
          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${palette.bg} ${palette.color} border ${palette.border}`}>
            {index + 1}
          </div>
          {/* Icon */}
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${palette.bg}`}>
            <Icon name={palette.icon as Parameters<typeof Icon>[0]['name']} size={16} className={palette.color} />
          </div>
          {/* Label */}
          <div className="flex-1 min-w-0">
            <p className={`text-xs font-semibold uppercase tracking-wider ${palette.color} opacity-70`}>{palette.label}</p>
            <p className="text-sm font-medium text-foreground truncate">{node.label}</p>
          </div>
          {/* Controls */}
          <div className="flex items-center gap-0.5 flex-shrink-0" onClick={e => e.stopPropagation()}>
            <button onClick={onMoveUp} disabled={isFirst} className="p-1 rounded hover:bg-white/60 disabled:opacity-30 transition-colors">
              <Icon name="ChevronUpIcon" size={13} className="text-muted-foreground" />
            </button>
            <button onClick={onMoveDown} disabled={isLast} className="p-1 rounded hover:bg-white/60 disabled:opacity-30 transition-colors">
              <Icon name="ChevronDownIcon" size={13} className="text-muted-foreground" />
            </button>
            <button onClick={onDelete} disabled={node.type === 'trigger' && index === 0} className="p-1 rounded hover:bg-red-100 disabled:opacity-30 transition-colors">
              <Icon name="TrashIcon" size={13} className="text-red-500" />
            </button>
          </div>
        </div>
        {/* Config summary */}
        {Object.keys(node.config).length > 0 && (
          <div className="px-4 pb-3 flex flex-wrap gap-1.5">
            {Object.entries(node.config).filter(([, v]) => v).map(([k, v]) => (
              <span key={k} className="px-2 py-0.5 rounded-full text-xs bg-white/70 text-muted-foreground border border-white/80">{v}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Node Config Panel ─────────────────────────────────────────────────────────
function NodeConfigPanel({ node, onChange }: { node: WorkflowNode; onChange: (updated: WorkflowNode) => void }) {
  const palette = NODE_PALETTE.find(p => p.type === node.type)!;

  function update(key: string, value: string) {
    const newConfig = { ...node.config, [key]: value };
    let newLabel = node.label;
    if (node.type === 'trigger') newLabel = newConfig.event || node.label;
    if (node.type === 'delay') newLabel = `Wait ${newConfig.amount || '?'} ${newConfig.unit || 'Days'}`;
    if (node.type === 'action') newLabel = newConfig.type || node.label;
    if (node.type === 'followup') newLabel = newConfig.type || node.label;
    if (node.type === 'condition') newLabel = `${newConfig.field || 'Field'} ${newConfig.operator || 'equals'} "${newConfig.value || '...'}"`;
    onChange({ ...node, config: newConfig, label: newLabel });
  }

  return (
    <div className="space-y-4">
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${palette.bg}`}>
        <Icon name={palette.icon as Parameters<typeof Icon>[0]['name']} size={16} className={palette.color} />
        <span className={`text-sm font-semibold ${palette.color}`}>{palette.label} Configuration</span>
      </div>

      {node.type === 'trigger' && (
        <div>
          <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Trigger Event</label>
          <select value={node.config.event || ''} onChange={e => update('event', e.target.value)}
            className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
            {TRIGGERS.map(t => <option key={t}>{t}</option>)}
          </select>
        </div>
      )}

      {node.type === 'condition' && (
        <>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Field</label>
            <select value={node.config.field || ''} onChange={e => update('field', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {CONDITION_FIELDS.map(f => <option key={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Operator</label>
            <select value={node.config.operator || ''} onChange={e => update('operator', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {CONDITION_OPERATORS.map(o => <option key={o}>{o}</option>)}
            </select>
          </div>
          {!['is empty', 'is not empty'].includes(node.config.operator || '') && (
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Value</label>
              <input value={node.config.value || ''} onChange={e => update('value', e.target.value)} placeholder="e.g. Hot Lead"
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            </div>
          )}
        </>
      )}

      {node.type === 'action' && (
        <>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Action Type</label>
            <select value={node.config.type || ''} onChange={e => update('type', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {ACTION_TYPES.map(a => <option key={a}>{a}</option>)}
            </select>
          </div>
          {['Send Email'].includes(node.config.type || '') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Subject</label>
                <input value={node.config.subject || ''} onChange={e => update('subject', e.target.value)} placeholder="Email subject..."
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Body</label>
                <textarea value={node.config.body || ''} onChange={e => update('body', e.target.value)} rows={3} placeholder="Email body..."
                  className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
              </div>
            </>
          )}
          {['Add Tag', 'Remove Tag', 'Add to Segment', 'Update Contact Field'].includes(node.config.type || '') && (
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Value</label>
              <input value={node.config.subject || ''} onChange={e => update('subject', e.target.value)} placeholder="Tag or segment name..."
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
            </div>
          )}
        </>
      )}

      {node.type === 'delay' && (
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Amount</label>
            <input type="number" min="1" value={node.config.amount || '1'} onChange={e => update('amount', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Unit</label>
            <select value={node.config.unit || 'Days'} onChange={e => update('unit', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {DELAY_UNITS.map(u => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>
      )}

      {node.type === 'followup' && (
        <>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Follow-up Type</label>
            <select value={node.config.type || ''} onChange={e => update('type', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {FOLLOWUP_TYPES.map(f => <option key={f}>{f}</option>)}
            </select>
          </div>
          {['Send SMS', 'Send Email'].includes(node.config.type || '') && (
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">Message</label>
              <textarea value={node.config.message || ''} onChange={e => update('message', e.target.value)} rows={3} placeholder="Message content..."
                className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary resize-none" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Visual Workflow Builder Modal ─────────────────────────────────────────────
function WorkflowBuilderModal({
  open, onClose, editTarget, brandView, onSave,
}: {
  open: boolean;
  onClose: () => void;
  editTarget: Workflow | null;
  brandView: BrandView;
  onSave: (name: string, brand: BrandView, nodes: WorkflowNode[]) => void;
}) {
  const [name, setName] = useState('');
  const [brand, setBrand] = useState<BrandView>(brandView);
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editTarget) {
      setName(editTarget.name);
      setBrand(editTarget.brand);
      setNodes(editTarget.nodes && editTarget.nodes.length > 0 ? editTarget.nodes : defaultNodes(editTarget.trigger));
    } else {
      setName('');
      setBrand(brandView);
      setNodes(defaultNodes('Lead Created'));
    }
    setSelectedNodeId(null);
    setNameError('');
  }, [open, editTarget, brandView]);

  const selectedNode = nodes.find(n => n.id === selectedNodeId) || null;

  function addNode(type: NodeType) {
    const def = NODE_DEFAULTS[type];
    const newNode: WorkflowNode = { id: makeNodeId(), type, label: def.label, config: { ...def.config } };
    setNodes(prev => [...prev, newNode]);
    setSelectedNodeId(newNode.id);
  }

  function deleteNode(id: string) {
    setNodes(prev => prev.filter(n => n.id !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);
  }

  function moveNode(id: string, dir: 'up' | 'down') {
    setNodes(prev => {
      const idx = prev.findIndex(n => n.id === id);
      if (idx < 0) return prev;
      const next = [...prev];
      const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= next.length) return prev;
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  }

  function updateNode(updated: WorkflowNode) {
    setNodes(prev => prev.map(n => n.id === updated.id ? updated : n));
  }

  function handleSave() {
    if (!name.trim()) { setNameError('Workflow name is required'); return; }
    onSave(name.trim(), brand, nodes);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch bg-foreground/40">
      <div className="flex flex-col w-full max-w-5xl mx-auto my-4 bg-card border border-border rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0 bg-card">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Icon name="BoltIcon" size={18} className="text-primary" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">{editTarget ? 'Edit Workflow' : 'Build New Workflow'}</h2>
              <p className="text-xs text-muted-foreground">Visual workflow builder — add and connect steps</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-muted transition-colors">
            <Icon name="XMarkIcon" size={18} />
          </button>
        </div>

        {/* Workflow name + brand */}
        <div className="px-6 py-3 border-b border-border flex-shrink-0 flex flex-wrap items-center gap-4 bg-muted/20">
          <div className="flex-1 min-w-48">
            <input
              value={name}
              onChange={e => { setName(e.target.value); setNameError(''); }}
              placeholder="Workflow name *"
              className={`w-full px-3 py-2 text-sm border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary ${nameError ? 'border-red-400' : 'border-border'}`}
            />
            {nameError && <p className="text-xs text-red-600 mt-1">{nameError}</p>}
          </div>
          <div>
            <select value={brand} onChange={e => setBrand(e.target.value)}
              className="px-3 py-2 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary">
              {BRANDS.map(b => <option key={b}>{b}</option>)}
            </select>
          </div>
          <button onClick={handleSave} className="btn-primary text-sm flex items-center gap-1.5">
            <Icon name="CheckIcon" size={15} />
            {editTarget ? 'Update Workflow' : 'Save Workflow'}
          </button>
        </div>

        {/* Main builder area */}
        <div className="flex flex-1 overflow-hidden">
          {/* Left: Add step palette */}
          <div className="w-52 flex-shrink-0 border-r border-border p-4 overflow-y-auto bg-muted/10">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Add Step</p>
            <div className="space-y-2">
              {NODE_PALETTE.map(p => (
                <button
                  key={p.type}
                  onClick={() => addNode(p.type)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${p.border} ${p.bg} hover:opacity-90 transition-all text-left group`}
                >
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 bg-white/60`}>
                    <Icon name={p.icon as Parameters<typeof Icon>[0]['name']} size={15} className={p.color} />
                  </div>
                  <div>
                    <p className={`text-xs font-semibold ${p.color}`}>{p.label}</p>
                    <p className="text-xs text-muted-foreground leading-tight">{p.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Center: Canvas */}
          <div className="flex-1 overflow-y-auto p-6 bg-[radial-gradient(circle_at_1px_1px,_hsl(var(--border))_1px,_transparent_0)] bg-[size:24px_24px]">
            {nodes.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
                <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
                  <Icon name="PlusCircleIcon" size={28} className="text-muted-foreground" />
                </div>
                <p className="text-sm font-medium text-muted-foreground">Add steps from the left panel</p>
                <p className="text-xs text-muted-foreground">Start with a Trigger, then add Conditions, Actions, Delays, and Follow-ups</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-0 pb-8">
                {nodes.map((node, idx) => (
                  <NodeCard
                    key={node.id}
                    node={node}
                    index={idx}
                    isSelected={selectedNodeId === node.id}
                    onSelect={() => setSelectedNodeId(selectedNodeId === node.id ? null : node.id)}
                    onDelete={() => deleteNode(node.id)}
                    onMoveUp={() => moveNode(node.id, 'up')}
                    onMoveDown={() => moveNode(node.id, 'down')}
                    isFirst={idx === 0}
                    isLast={idx === nodes.length - 1}
                  />
                ))}
                {/* End cap */}
                <div className="flex flex-col items-center mt-2">
                  <div className="w-0.5 h-5 bg-border" />
                  <div className="w-8 h-8 rounded-full border-2 border-dashed border-border flex items-center justify-center text-muted-foreground">
                    <Icon name="FlagIcon" size={14} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">End of workflow</p>
                </div>
              </div>
            )}
          </div>

          {/* Right: Config panel */}
          <div className="w-64 flex-shrink-0 border-l border-border p-4 overflow-y-auto bg-card">
            {selectedNode ? (
              <NodeConfigPanel node={selectedNode} onChange={updateNode} />
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-2 text-center">
                <Icon name="CursorArrowRaysIcon" size={28} className="text-muted-foreground" />
                <p className="text-sm font-medium text-muted-foreground">Select a step</p>
                <p className="text-xs text-muted-foreground">Click any step on the canvas to configure it</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AutomationPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>(initialWorkflows);
  const [brands, setBrands] = useState<string[]>(DEFAULT_BRANDS);
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [brandView, setBrandView] = useState<BrandView>('1Tech Academy');
  const [showBuilder, setShowBuilder] = useState(false);
  const [editTarget, setEditTarget] = useState<Workflow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [liveIndicator, setLiveIndicator] = useState(false);

  function addToast(msg: string, type: Toast['type'] = 'success') {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as Workflow[];
        if (parsed && parsed.length > 0) setWorkflows(parsed);
      }
    } catch { /* ignore */ }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(workflows)); } catch { /* ignore */ }
  }, [workflows, hydrated]);

  useEffect(() => {
    const unsub = crmStore.subscribe(() => {
      setLiveIndicator(true);
      setTimeout(() => setLiveIndicator(false), 2000);
    });
    return unsub;
  }, []);

  function openCreate() {
    setEditTarget(null);
    setShowBuilder(true);
  }

  function openEdit(w: Workflow) {
    setEditTarget(w);
    setShowBuilder(true);
  }

  function handleBuilderSave(name: string, brand: BrandView, nodes: WorkflowNode[]) {
    const triggerNode = nodes.find(n => n.type === 'trigger');
    const trigger = triggerNode?.config.event || triggerNode?.label || 'Manual Trigger';

    if (editTarget) {
      const updated = workflows.map(w =>
        w.id === editTarget.id ? { ...w, name, brand, nodes, trigger } : w
      );
      setWorkflows(updated);
      addToast(`Workflow "${name}" updated`);
      crmStore.addActivity({ type: 'campaign', message: `Workflow "${name}" updated`, actor: crmStore.currentUser.name, time: 'just now', icon: 'BoltIcon', color: 'text-purple-500', bg: 'bg-purple-50' });
    } else {
      const newId = `WF${String(workflows.length + 1).padStart(3, '0')}`;
      const newWorkflow: Workflow = {
        id: newId, name, trigger, status: 'Draft',
        enrolled: 0, completed: 0, conversionRate: 0, lastTriggered: '—',
        createdAt: new Date().toISOString().split('T')[0],
        createdBy: crmStore.currentUser.name,
        nodes, brand, body: '',
      };
      setWorkflows(prev => [newWorkflow, ...prev]);
      addToast(`Workflow "${name}" created`);
      crmStore.addActivity({ type: 'campaign', message: `New workflow "${name}" created for ${brand}`, actor: crmStore.currentUser.name, time: 'just now', icon: 'BoltIcon', color: 'text-purple-500', bg: 'bg-purple-50' });
    }
    setShowBuilder(false);
  }

  function handleDelete() {
    if (!deleteTarget) return;
    setWorkflows(ws => ws.filter(w => w.id !== deleteTarget.id));
    addToast('Workflow deleted', 'info');
    setDeleteTarget(null);
  }

  function toggleStatus(w: Workflow) {
    const next = w.status === 'Active' ? 'Paused' : 'Active';
    setWorkflows(ws => ws.map(x => x.id === w.id ? { ...x, status: next } : x));
    addToast(`"${w.name}" ${next === 'Active' ? 'activated' : 'paused'}`);
    crmStore.addActivity({ type: 'campaign', message: `Workflow "${w.name}" ${next === 'Active' ? 'activated' : 'paused'}`, actor: crmStore.currentUser.name, time: 'just now', icon: 'BoltIcon', color: 'text-purple-500', bg: 'bg-purple-50' });
  }

  function handleAddBrand(b: string) {
    if (!brands.includes(b)) setBrands(prev => [...prev, b]);
  }

  const filtered = workflows.filter(w => {
    const matchSearch = w.name.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'All' || w.status === filterStatus;
    const matchBrand = w.brand === brandView;
    return matchSearch && matchStatus && matchBrand;
  });

  return (
    <AppLayout currentPath="/automation">
      {/* Toast notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium text-white pointer-events-auto ${t.type === 'success' ? 'bg-green-600' : t.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>
            {t.msg}
          </div>
        ))}
      </div>

      <div className="space-y-6 fade-in">
        {/* Brand Dropdown */}
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-muted-foreground">Brand View:</span>
          <BrandDropdown brands={brands} value={brandView} onChange={setBrandView} onAddBrand={handleAddBrand} />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Marketing Automation</h1>
              {liveIndicator && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">Lead nurturing & automated follow-up · {brandView}</p>
          </div>
          <button onClick={openCreate} className="btn-primary text-xs gap-1.5 flex items-center">
            <Icon name="PlusIcon" size={15} />
            New Workflow
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Active Workflows', value: filtered.filter(w => w.status === 'Active').length.toString(), icon: 'BoltIcon', color: 'bg-green-50 border-green-200 text-green-700' },
            { label: 'Total Enrolled', value: filtered.reduce((s, w) => s + w.enrolled, 0).toLocaleString(), icon: 'UsersIcon', color: 'bg-blue-50 border-blue-200 text-blue-700' },
            { label: 'Avg Conversion', value: (() => { const arr = filtered.filter(w => w.conversionRate > 0); return arr.length ? `${(arr.reduce((s, w) => s + w.conversionRate, 0) / arr.length).toFixed(1)}%` : '—'; })(), icon: 'ArrowTrendingUpIcon', color: 'bg-purple-50 border-purple-200 text-purple-700' },
            { label: 'Total Workflows', value: filtered.length.toString(), icon: 'RectangleStackIcon', color: 'bg-amber-50 border-amber-200 text-amber-700' },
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

        {/* Workflows Table */}
        <div className="card border border-border">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-foreground">Automation Workflows — {brandView}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                className="text-sm border border-border rounded-lg px-2 py-1.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="All">All Status</option>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </select>
              <div className="relative">
                <Icon name="MagnifyingGlassIcon" size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input type="text" placeholder="Search workflows..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary w-44" />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Workflow</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Trigger</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Steps</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Enrolled</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Conversion</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Last Triggered</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No workflows found for {brandView}</td></tr>
                ) : filtered.map(w => (
                  <tr key={w.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium text-foreground">{w.name}</p>
                        <p className="text-xs text-muted-foreground">{w.createdBy}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{w.trigger}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 flex-wrap">
                        {(w.nodes || []).slice(0, 4).map((node, i) => {
                          const p = NODE_PALETTE.find(x => x.type === node.type);
                          return p ? (
                            <span key={i} title={node.label} className={`w-5 h-5 rounded flex items-center justify-center ${p.bg}`}>
                              <Icon name={p.icon as Parameters<typeof Icon>[0]['name']} size={11} className={p.color} />
                            </span>
                          ) : null;
                        })}
                        {(w.nodes || []).length > 4 && <span className="text-xs text-muted-foreground">+{(w.nodes || []).length - 4}</span>}
                        <span className="text-xs text-muted-foreground ml-1">{(w.nodes || []).length} steps</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[w.status]}`}>{w.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{w.enrolled.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{w.conversionRate > 0 ? `${w.conversionRate}%` : '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{w.lastTriggered}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(w)} title="Edit workflow" className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                          <Icon name="PencilIcon" size={14} />
                        </button>
                        <button onClick={() => toggleStatus(w)} title={w.status === 'Active' ? 'Pause' : 'Activate'} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground">
                          <Icon name={w.status === 'Active' ? 'PauseIcon' : 'PlayIcon'} size={14} />
                        </button>
                        <button onClick={() => setDeleteTarget(w)} title="Delete" className="p-1.5 rounded hover:bg-red-50 transition-colors text-muted-foreground hover:text-red-600">
                          <Icon name="TrashIcon" size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Visual Workflow Builder */}
      <WorkflowBuilderModal
        open={showBuilder}
        onClose={() => setShowBuilder(false)}
        editTarget={editTarget}
        brandView={brandView}
        onSave={handleBuilderSave}
      />

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30">
          <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-sm mx-4 p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Delete Workflow</h2>
            <p className="text-sm text-muted-foreground mb-5">Are you sure you want to delete <strong>{deleteTarget.name}</strong>?</p>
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
