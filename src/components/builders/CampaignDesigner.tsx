'use client';
import React, { useState } from 'react';
import Icon from '@/components/ui/AppIcon';
import {
  CampaignDesign, DesignBlock, BlockType, createBlock, FONT_OPTIONS,
} from '@/lib/builderStore';

interface Props {
  design: CampaignDesign;
  onChange: (d: CampaignDesign) => void;
}

const BLOCK_PALETTE: { type: BlockType; label: string; icon: string }[] = [
  { type: 'header', label: 'Headline', icon: 'Bars3CenterLeftIcon' },
  { type: 'text', label: 'Text', icon: 'DocumentTextIcon' },
  { type: 'image', label: 'Image', icon: 'PhotoIcon' },
  { type: 'button', label: 'Button', icon: 'CursorArrowRaysIcon' },
  { type: 'columns', label: 'Columns', icon: 'ViewColumnsIcon' },
  { type: 'form', label: 'Signup Form', icon: 'ClipboardDocumentListIcon' },
  { type: 'divider', label: 'Divider', icon: 'MinusIcon' },
  { type: 'footer', label: 'Footer', icon: 'ArrowDownIcon' },
];

const inputCls = 'w-full px-2.5 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-2 focus:ring-primary';

export function DesignPreview({ design, device = 'desktop' }: { design: CampaignDesign; device?: 'desktop' | 'mobile' }) {
  const t = design.theme;
  const isPage = design.kind === 'Landing Page';
  return (
    <div className={`mx-auto transition-all ${device === 'mobile' ? 'max-w-[360px]' : isPage ? 'max-w-full' : 'max-w-[640px]'}`}>
      <div style={{ backgroundColor: t.backgroundColor, color: t.textColor, fontFamily: t.fontFamily }} className="rounded-lg overflow-hidden border border-border shadow-sm">
        {design.blocks.map(b => (
          <div key={b.id} className="px-6 py-4" style={{ textAlign: b.align || 'left' }}>
            {b.type === 'header' && (
              <>
                <h2 className="text-2xl font-bold" style={{ color: t.primaryColor }}>{b.title}</h2>
                {b.text && <p className="mt-1 opacity-80">{b.text}</p>}
              </>
            )}
            {b.type === 'text' && <p className="whitespace-pre-wrap leading-relaxed">{b.text}</p>}
            {b.type === 'image' && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.imageUrl} alt={b.imageAlt || 'Design image'} className="w-full rounded-md object-cover max-h-72" />
            )}
            {b.type === 'button' && (
              <span className="inline-block px-5 py-2.5 text-white font-semibold text-sm" style={{ backgroundColor: t.primaryColor, borderRadius: t.buttonRadius }}>
                {b.buttonLabel}
              </span>
            )}
            {b.type === 'divider' && <hr className="border-t border-gray-300" />}
            {b.type === 'columns' && (
              <div className={`grid gap-4 ${device === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`} style={{ textAlign: 'left' }}>
                {(b.columns || []).map((c, i) => (
                  <div key={i} className="p-3 rounded-md bg-black/5">
                    <p className="font-semibold" style={{ color: t.primaryColor }}>{c.title}</p>
                    <p className="text-sm mt-1 opacity-80">{c.text}</p>
                  </div>
                ))}
              </div>
            )}
            {b.type === 'form' && (
              <div className="max-w-sm mx-auto space-y-2" style={{ textAlign: 'left' }}>
                <p className="font-semibold text-center">{b.title}</p>
                <div className="h-9 rounded border border-gray-300 bg-white/70 px-3 flex items-center text-xs text-gray-400">Full name</div>
                <div className="h-9 rounded border border-gray-300 bg-white/70 px-3 flex items-center text-xs text-gray-400">Email address</div>
                <div className="text-center text-white font-semibold text-sm py-2.5" style={{ backgroundColor: t.primaryColor, borderRadius: t.buttonRadius }}>{b.buttonLabel}</div>
              </div>
            )}
            {b.type === 'footer' && <p className="text-xs opacity-60">{b.text}</p>}
          </div>
        ))}
        {design.blocks.length === 0 && <p className="p-10 text-center text-sm text-gray-400">Add blocks from the left to start designing</p>}
      </div>
    </div>
  );
}

export default function CampaignDesigner({ design, onChange }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(design.blocks[0]?.id ?? null);
  const [tab, setTab] = useState<'blocks' | 'style'>('blocks');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const selected = design.blocks.find(b => b.id === selectedId) || null;

  function updateBlock(id: string, patch: Partial<DesignBlock>) {
    onChange({ ...design, blocks: design.blocks.map(b => (b.id === id ? { ...b, ...patch } : b)) });
  }
  function addBlock(type: BlockType) {
    const nb = createBlock(type);
    onChange({ ...design, blocks: [...design.blocks, nb] });
    setSelectedId(nb.id);
  }
  function moveBlock(id: string, dir: -1 | 1) {
    const idx = design.blocks.findIndex(b => b.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= design.blocks.length) return;
    const next = [...design.blocks];
    [next[idx], next[to]] = [next[to], next[idx]];
    onChange({ ...design, blocks: next });
  }
  function removeBlock(id: string) {
    onChange({ ...design, blocks: design.blocks.filter(b => b.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }
  function setTheme(patch: Partial<CampaignDesign['theme']>) {
    onChange({ ...design, theme: { ...design.theme, ...patch } });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 min-h-[480px]">
      {/* Left panel */}
      <div className="border border-border rounded-xl bg-card flex flex-col max-h-[620px]">
        <div className="flex border-b border-border">
          {(['blocks', 'style'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={`flex-1 py-2.5 text-xs font-semibold capitalize border-b-2 ${tab === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}>
              {t === 'blocks' ? 'Content' : 'Design'}
            </button>
          ))}
        </div>

        <div className="p-3 overflow-y-auto space-y-4">
          {tab === 'blocks' && (
            <>
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Add block</p>
                <div className="grid grid-cols-2 gap-2">
                  {BLOCK_PALETTE.map(p => (
                    <button key={p.type} type="button" onClick={() => addBlock(p.type)}
                      className="flex items-center gap-1.5 px-2 py-2 text-xs border border-border rounded-lg hover:border-primary hover:bg-primary/5 transition-colors">
                      <Icon name={p.icon as Parameters<typeof Icon>[0]['name']} size={14} />
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-2">Layout ({design.blocks.length})</p>
                <div className="space-y-1">
                  {design.blocks.map((b, i) => (
                    <div key={b.id} onClick={() => setSelectedId(b.id)}
                      className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs cursor-pointer ${selectedId === b.id ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted'}`}>
                      <span className="flex-1 capitalize truncate">{i + 1}. {b.type === 'header' ? 'Headline' : b.type}</span>
                      <button type="button" aria-label="Move up" onClick={e => { e.stopPropagation(); moveBlock(b.id, -1); }} className="p-0.5 hover:text-primary"><Icon name="ChevronUpIcon" size={12} /></button>
                      <button type="button" aria-label="Move down" onClick={e => { e.stopPropagation(); moveBlock(b.id, 1); }} className="p-0.5 hover:text-primary"><Icon name="ChevronDownIcon" size={12} /></button>
                      <button type="button" aria-label="Remove block" onClick={e => { e.stopPropagation(); removeBlock(b.id); }} className="p-0.5 hover:text-red-600"><Icon name="TrashIcon" size={12} /></button>
                    </div>
                  ))}
                </div>
              </div>

              {selected && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground capitalize">Edit {selected.type}</p>
                  {(selected.type === 'header' || selected.type === 'form') && (
                    <input className={inputCls} value={selected.title || ''} onChange={e => updateBlock(selected.id, { title: e.target.value })} placeholder="Title" />
                  )}
                  {(selected.type === 'header' || selected.type === 'text' || selected.type === 'footer') && (
                    <textarea className={inputCls} rows={3} value={selected.text || ''} onChange={e => updateBlock(selected.id, { text: e.target.value })} placeholder="Text" />
                  )}
                  {selected.type === 'image' && (
                    <>
                      <input className={inputCls} value={selected.imageUrl || ''} onChange={e => updateBlock(selected.id, { imageUrl: e.target.value })} placeholder="Image URL" />
                      <input className={inputCls} value={selected.imageAlt || ''} onChange={e => updateBlock(selected.id, { imageAlt: e.target.value })} placeholder="Image description (alt text)" />
                    </>
                  )}
                  {(selected.type === 'button' || selected.type === 'form') && (
                    <input className={inputCls} value={selected.buttonLabel || ''} onChange={e => updateBlock(selected.id, { buttonLabel: e.target.value })} placeholder="Button label" />
                  )}
                  {selected.type === 'button' && (
                    <input className={inputCls} value={selected.buttonUrl || ''} onChange={e => updateBlock(selected.id, { buttonUrl: e.target.value })} placeholder="Button link URL" />
                  )}
                  {selected.type === 'columns' && (selected.columns || []).map((c, i) => (
                    <div key={i} className="space-y-1 p-2 bg-muted/40 rounded-lg">
                      <input className={inputCls} value={c.title} onChange={e => updateBlock(selected.id, { columns: (selected.columns || []).map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} placeholder="Column title" />
                      <textarea className={inputCls} rows={2} value={c.text} onChange={e => updateBlock(selected.id, { columns: (selected.columns || []).map((x, j) => j === i ? { ...x, text: e.target.value } : x) })} placeholder="Column text" />
                    </div>
                  ))}
                  {selected.type !== 'divider' && selected.type !== 'columns' && (
                    <div className="flex gap-1">
                      {(['left', 'center', 'right'] as const).map(a => (
                        <button key={a} type="button" onClick={() => updateBlock(selected.id, { align: a })}
                          className={`flex-1 py-1 text-xs rounded border capitalize ${selected.align === a ? 'bg-primary text-white border-primary' : 'border-border'}`}>{a}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'style' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([['primaryColor', 'Accent'], ['backgroundColor', 'Background'], ['textColor', 'Text']] as const).map(([key, label]) => (
                  <label key={key} className="text-xs text-muted-foreground block">
                    {label}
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
              <div>
                <p className="text-xs text-muted-foreground mb-1">Quick palettes</p>
                <div className="flex gap-2">
                  {[['#2563eb', '#ffffff', '#111827'], ['#db2777', '#fff7fb', '#3b0a24'], ['#059669', '#f0fdf4', '#064e3b'], ['#f59e0b', '#111827', '#f9fafb']].map(([p, bg, tx]) => (
                    <button key={p} type="button" aria-label={`Palette ${p}`} onClick={() => setTheme({ primaryColor: p, backgroundColor: bg, textColor: tx })}
                      className="w-8 h-8 rounded-full border-2 border-white shadow ring-1 ring-border" style={{ background: `linear-gradient(135deg, ${p} 50%, ${bg} 50%)` }} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Preview */}
      <div className="border border-border rounded-xl bg-muted/30 flex flex-col">
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <p className="text-xs font-semibold text-muted-foreground">Live preview</p>
          <div className="flex gap-1">
            {(['desktop', 'mobile'] as const).map(d => (
              <button key={d} type="button" onClick={() => setDevice(d)} aria-label={`${d} preview`}
                className={`p-1.5 rounded ${device === d ? 'bg-card shadow-sm text-primary' : 'text-muted-foreground'}`}>
                <Icon name={d === 'desktop' ? 'ComputerDesktopIcon' : 'DevicePhoneMobileIcon'} size={15} />
              </button>
            ))}
          </div>
        </div>
        <div className="p-4 overflow-auto max-h-[560px]">
          <DesignPreview design={design} device={device} />
        </div>
      </div>
    </div>
  );
}
