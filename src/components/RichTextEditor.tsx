'use client';
import React, { useRef, useCallback, useEffect } from 'react';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
}

const FONTS = ['Default', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS'];

export default function RichTextEditor({ value, onChange, placeholder = 'Write your content here...', rows = 5, className = '' }: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const isInternalChange = useRef(false);

  useEffect(() => {
    if (editorRef.current && !isInternalChange.current) {
      if (editorRef.current.innerHTML !== value) {
        editorRef.current.innerHTML = value || '';
      }
    }
    isInternalChange.current = false;
  }, [value]);

  const exec = useCallback((command: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, val);
    isInternalChange.current = true;
    onChange(editorRef.current?.innerHTML || '');
  }, [onChange]);

  const handleInput = useCallback(() => {
    isInternalChange.current = true;
    onChange(editorRef.current?.innerHTML || '');
  }, [onChange]);

  const handleFont = useCallback((font: string) => {
    if (font === 'Default') {
    } else {
    }
  }, [exec]);

  const minHeight = `${rows * 1.6}rem`;

  return (
    <div className={`border border-border rounded-lg overflow-hidden bg-background ${className}`}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-border bg-muted/30">
        {/* Font selector */}
        <select
          onChange={e => handleFont(e.target.value)}
          defaultValue="Default"
          className="text-xs border border-border rounded px-1.5 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-primary mr-1"
          title="Font Family"
        >
          {FONTS.map(f => <option key={f} value={f}>{f}</option>)}
        </select>

        {/* Bold */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground font-bold text-sm"
          title="Bold"
        >
          B
        </button>

        {/* Italic */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground italic text-sm"
          title="Italic"
        >
          I
        </button>

        {/* Underline */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground underline text-sm"
          title="Underline"
        >
          U
        </button>

        <div className="w-px h-5 bg-border mx-1" />

        {/* Align Left */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground text-sm"
          title="Align Left"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <rect x="0" y="1" width="14" height="2" rx="1"/>
            <rect x="0" y="5" width="10" height="2" rx="1"/>
            <rect x="0" y="9" width="14" height="2" rx="1"/>
            <rect x="0" y="13" width="8" height="1" rx="0.5"/>
          </svg>
        </button>

        {/* Align Center */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground text-sm"
          title="Align Center"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <rect x="0" y="1" width="14" height="2" rx="1"/>
            <rect x="2" y="5" width="10" height="2" rx="1"/>
            <rect x="0" y="9" width="14" height="2" rx="1"/>
            <rect x="3" y="13" width="8" height="1" rx="0.5"/>
          </svg>
        </button>

        {/* Align Right */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground text-sm"
          title="Align Right"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <rect x="0" y="1" width="14" height="2" rx="1"/>
            <rect x="4" y="5" width="10" height="2" rx="1"/>
            <rect x="0" y="9" width="14" height="2" rx="1"/>
            <rect x="6" y="13" width="8" height="1" rx="0.5"/>
          </svg>
        </button>

        {/* Justify */}
        <button
          type="button"
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted transition-colors text-foreground text-sm"
          title="Justify"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
            <rect x="0" y="1" width="14" height="2" rx="1"/>
            <rect x="0" y="5" width="14" height="2" rx="1"/>
            <rect x="0" y="9" width="14" height="2" rx="1"/>
            <rect x="0" y="13" width="14" height="1" rx="0.5"/>
          </svg>
        </button>
      </div>

      {/* Editable area */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        data-placeholder={placeholder}
        className="px-3 py-2 text-sm text-foreground focus:outline-none overflow-y-auto empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
        style={{ minHeight }}
      />
    </div>
  );
}
