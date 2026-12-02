'use client';
import React, { useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  FormDesign, FormField, FieldType, FIELD_TYPES, createField, FONT_OPTIONS,
} from '@/lib/builderStore';

interface Props {
  design: FormDesign;
  onChange: (d: FormDesign) => void;
}

const inputCls = 'w-full px-2.5 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary';

function FieldPreview({ f, color }: { f: FormField; color: string }) {
  const base = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white text-gray-700';
  switch (f.type) {
    case 'long_text': return <textarea className={base} rows={3} disabled placeholder="Type your answer" />;
    case 'dropdown':
      return <select className={base} disabled><option>Select an option</option>{(f.options || []).map(o => <option key={o}>{o}</option>)}</select>;
    case 'multiple_choice':
      return <div className="space-y-1">{(f.options || []).map(o => <label key={o} className="flex items-center gap-2 text-sm"><input type="radio" disabled /> {o}</label>)}</div>;
    case 'checkbox':
      return <div className="space-y-1">{(f.options || []).map(o => <label key={o} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled /> {o}</label>)}</div>;
    case 'rating':
      return <div className="flex gap-1">{[1, 2, 3, 4, 5].map(i => <Icon key={i} name="StarIcon" size={24} className="text-amber-400" />)}</div>;
    case 'nps':
      return <div className="flex flex-wrap gap-1">{Array.from({ length: 11 }, (_, i) => <span key={i} className="w-8 h-8 rounded border border-gray-300 text-xs flex items-center justify-center bg-white text-gray-700">{i}</span>)}</div>;
    case 'yes_no':
      return <div className="flex gap-2">{['Yes', 'No'].map(o => <span key={o} className="px-4 py-1.5 rounded-md border text-sm bg-white text-gray-700" style={{ borderColor: color }}>{o}</span>)}</div>;
    case 'date': return <input type="date" className={base} disabled />;
    default: return <input className={base} disabled placeholder={f.type === 'email' ? 'name@example.com' : 'Type your answer'} />;
  }
}

export function FormPreview({ design, kind }: { design: FormDesign; kind: 'Form' | 'Survey' }) {
  const t = design.theme;
  return (
    <div className="max-w-xl mx-auto rounded-lg border border-border shadow-sm overflow-hidden" style={{ backgroundColor: t.backgroundColor, color: t.textColor, fontFamily: t.fontFamily }}>
      <div className="h-2" style={{ backgroundColor: t.primaryColor }} />
      <div className="p-6 space-y-5">
        <div>
          <h2 className="text-xl font-bold" style={{ color: t.primaryColor }}>{design.title || `Untitled ${kind.toLowerCase()}`}</h2>
          {design.description && <p className="text-sm mt-1 opacity-80">{design.description}</p>}
        </div>
        {design.fields.map((f, i) => (
          <div key={f.id} className="space-y-1.5">
            <p className="text-sm font-medium">{kind === 'Survey' ? `${i + 1}. ` : ''}{f.label}{f.required && <span className="text-red-500"> *</span>}</p>
            <FieldPreview f={f} color={t.primaryColor} />
          </div>
        ))}
        {design.fields.length === 0 && <p className="text-sm text-center opacity-60 py-6">Add questions from the left panel</p>}
        <div className="text-center text-white font-semibold text-sm py-2.5" style={{ backgroundColor: t.primaryColor, borderRadius: t.buttonRadius }}>{design.submitLabel || 'Submit'}</div>
      </div>
    </div>
  );
}

export default function FormBuilder({ design, onChange, kind }: Props & { kind: 'Form' | 'Survey' }) {
  const [tab, setTab] = useState<'questions' | 'settings' | 'style'>('questions');
  const [selectedId, setSelectedId] = useState<string | null>(design.fields[0]?.id ?? null);
  const selected = design.fields.find(f => f.id === selectedId) || null;

  function update(patch: Partial<FormDesign>) { onChange({ ...design, ...patch }); }
  function updateField(id: string, patch: Partial<FormField>) {
    update({ fields: design.fields.map(f => (f.id === id ? { ...f, ...patch } : f)) });
  }
  function addField(type: FieldType) {
    const nf = createField(type);
    update({ fields: [...design.fields, nf] });
    setSelectedId(nf.id);
  }
  function moveField(id: string, dir: -1 | 1) {
    const idx = design.fields.findIndex(f => f.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= design.fields.length) return;
    const next = [...design.fields];
    [next[idx], next[to]] = [next[to], next[idx]];
    update({ fields: next });
  }
  function removeField(id: string) {
    update({ fields: design.fields.filter(f => f.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }
  function setTheme(patch: Partial<FormDesign['theme']>) { update({ theme: { ...design.theme, ...patch } }); }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 min-h-[480px]">
      <div className="border border-border rounded-xl bg-card flex flex-col max-h-[620px]">
        <div className="flex border-b border-border">
          {(['questions', 'settings', 'style'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={`flex-1 py-2.5 text-xs font-semibold capitalize border-b-2 ${tab === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
              {t === 'questions' ? (kind === 'Survey' ? 'Questions' : 'Fields') : t}
            </button>
          ))}
        </div>
        <div className="p-3 overflow-y-auto space-y-4">
          {tab === 'questions' && (
            <>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Add {kind === 'Survey' ? 'question' : 'field'}</p>
                <div className="grid grid-cols-2 gap-2">
                  {FIELD_TYPES.map(ft => (
                    <button key={ft.type} type="button" onClick={() => addField(ft.type)}
                      className="flex items-center gap-1.5 px-2 py-2 text-xs border border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors text-left">
                      <Icon name={ft.icon as Parameters<typeof Icon>[0]['name']} size={14} />
                      {ft.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                {design.fields.map((f, i) => (
                  <div key={f.id} onClick={() => setSelectedId(f.id)}
                    className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs cursor-pointer ${selectedId === f.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted'}`}>
                    <span className="flex-1 truncate">{i + 1}. {f.label}</span>
                    <button type="button" aria-label="Move up" onClick={e => { e.stopPropagation(); moveField(f.id, -1); }} className="p-0.5 hover:text-primary"><Icon name="ChevronUpIcon" size={12} /></button>
                    <button type="button" aria-label="Move down" onClick={e => { e.stopPropagation(); moveField(f.id, 1); }} className="p-0.5 hover:text-primary"><Icon name="ChevronDownIcon" size={12} /></button>
                    <button type="button" aria-label="Remove" onClick={e => { e.stopPropagation(); removeField(f.id); }} className="p-0.5 hover:text-red-600"><Icon name="TrashIcon" size={12} /></button>
                  </div>
                ))}
              </div>
              {selected && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Edit {selected.type.replace('_', ' ')}</p>
                  <input className={inputCls} value={selected.label} onChange={e => updateField(selected.id, { label: e.target.value })} placeholder="Label / question" />
                  {selected.options && (
                    <textarea className={inputCls} rows={4} value={selected.options.join('\n')}
                      onChange={e => updateField(selected.id, { options: e.target.value.split('\n') })} placeholder="One option per line" />
                  )}
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={selected.required} onChange={e => updateField(selected.id, { required: e.target.checked })} />
                    Required
                  </label>
                </div>
              )}
            </>
          )}
          {tab === 'settings' && (
            <div className="space-y-3">
              <label className="text-xs text-muted-foreground block">Title
                <input className={`${inputCls} mt-1`} value={design.title} onChange={e => update({ title: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground block">Description
                <textarea className={`${inputCls} mt-1`} rows={3} value={design.description} onChange={e => update({ description: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground block">Submit button label
                <input className={`${inputCls} mt-1`} value={design.submitLabel} onChange={e => update({ submitLabel: e.target.value })} />
              </label>
              <label className="text-xs text-muted-foreground block">Thank-you message
                <textarea className={`${inputCls} mt-1`} rows={2} value={design.thankYouMessage} onChange={e => update({ thankYouMessage: e.target.value })} />
              </label>
            </div>
          )}
          {tab === 'style' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([['primaryColor', 'Accent'], ['backgroundColor', 'Background'], ['textColor', 'Text']] as const).map(([key, label]) => (
                  <label key={key} className="text-xs text-muted-foreground block">{label}
                    <input type="color" value={design.theme[key]} onChange={e => setTheme({ [key]: e.target.value })} className="w-full h-9 mt-1 rounded border border-border cursor-pointer" />
                  </label>
                ))}
              </div>
              <label className="text-xs text-muted-foreground block">Font
                <select className={`${inputCls} mt-1`} value={design.theme.fontFamily} onChange={e => setTheme({ fontFamily: e.target.value })}>
                  {FONT_OPTIONS.map(f => <option key={f}>{f}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground block">Button roundness ({design.theme.buttonRadius}px)
                <input type="range" min={0} max={24} value={design.theme.buttonRadius} onChange={e => setTheme({ buttonRadius: Number(e.target.value) })} className="w-full mt-1" />
              </label>
            </div>
          )}
        </div>
      </div>
      <div className="border border-border rounded-xl bg-muted/30 flex flex-col">
        <div className="px-3 py-2 border-b border-border"><p className="text-xs font-semibold text-muted-foreground">Live preview</p></div>
        <div className="p-4 overflow-auto max-h-[560px]"><FormPreview design={design} kind={kind} /></div>
      </div>
    </div>
  );
}
