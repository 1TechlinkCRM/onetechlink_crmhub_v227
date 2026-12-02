'use client';
import React from 'react';
import Icon from '@/components/ui/AppIcon';

export const MAX_PAGE_SIZE = 10;

interface PaginationProps {
  page: number;
  total: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
}

export default function Pagination({ page, total, pageSize = MAX_PAGE_SIZE, onPageChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  if (total <= pageSize) return null;
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, total);

  const pages: number[] = [];
  const start = Math.max(1, Math.min(safePage - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  for (let i = start; i <= end; i++) pages.push(i);

  return (
    <div className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-2 bg-muted/20">
      <span className="text-xs text-muted-foreground">
        Showing {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          className="p-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Previous page"
        >
          <Icon name="ChevronLeftIcon" size={14} />
        </button>
        {pages.map(p => (
          <button
            key={p}
            onClick={() => onPageChange(p)}
            className={`min-w-[30px] px-2 py-1 rounded-lg text-xs font-medium border transition-colors ${
              p === safePage ? 'bg-primary text-white border-primary' : 'border-border hover:bg-muted text-foreground'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          className="p-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Next page"
        >
          <Icon name="ChevronRightIcon" size={14} />
        </button>
      </div>
    </div>
  );
}
