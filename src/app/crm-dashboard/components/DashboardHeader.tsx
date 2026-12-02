'use client';
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { crmStore } from '@/lib/crmStore';

export default function DashboardHeader() {
  const [dateStr, setDateStr] = useState('');
  const [currentUser, setCurrentUser] = useState(crmStore.currentUser);
  const [brands, setBrands] = useState<string[]>(crmStore.brands);
  const [selectedBrand, setSelectedBrandState] = useState<string>(crmStore.dashboardBrand);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const setSelectedBrand = (brand: string) => {
    setSelectedBrandState(brand);
    crmStore.setDashboardBrand(brand);
  };

  useEffect(() => {
    const d = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    setDateStr(d.toLocaleDateString('en-GB', options));

    const unsub = crmStore.subscribe(() => {
      setCurrentUser({ ...crmStore.currentUser });
      setBrands([...crmStore.brands]);
      setSelectedBrandState(crmStore.dashboardBrand);
    });

    return unsub;
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleAddBrand() {
    const trimmed = newBrandName.trim();
    if (!trimmed) return;
    const added = crmStore.addBrand(trimmed);
    if (added) {
      setSelectedBrand(trimmed);
    }
    setNewBrandName('');
    setShowAddModal(false);
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">CRM Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {dateStr || 'Thursday, 20 August 2026'} · Welcome, {currentUser.name}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Brand View Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(o => !o)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border border-border text-sm font-medium text-foreground hover:bg-muted/50 transition-colors shadow-sm"
            >
              <Icon name="BuildingOffice2Icon" size={15} className="text-primary" />
              <span>{selectedBrand}</span>
              <Icon name="ChevronDownIcon" size={14} className={`text-muted-foreground transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {dropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-border rounded-xl shadow-lg z-50 py-1 overflow-hidden">
                {/* All Brands option */}
                <button
                  onClick={() => { setSelectedBrand('All Brands'); setDropdownOpen(false); }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50 transition-colors ${selectedBrand === 'All Brands' ? 'text-primary font-medium bg-primary/5' : 'text-foreground'}`}
                >
                  <Icon name="Squares2X2Icon" size={14} className="text-muted-foreground" />
                  All Brands
                  {selectedBrand === 'All Brands' && <Icon name="CheckIcon" size={13} className="ml-auto text-primary" />}
                </button>

                <div className="border-t border-border/60 my-1" />

                {/* Individual brands */}
                {brands.map(brand => (
                  <button
                    key={brand}
                    onClick={() => { setSelectedBrand(brand); setDropdownOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/50 transition-colors ${selectedBrand === brand ? 'text-primary font-medium bg-primary/5' : 'text-foreground'}`}
                  >
                    <span className="w-2 h-2 rounded-full bg-primary/60 flex-shrink-0" />
                    {brand}
                    {selectedBrand === brand && <Icon name="CheckIcon" size={13} className="ml-auto text-primary" />}
                  </button>
                ))}

                <div className="border-t border-border/60 my-1" />

                {/* + Brand option */}
                <button
                  onClick={() => { setDropdownOpen(false); setShowAddModal(true); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-primary font-medium hover:bg-primary/5 transition-colors"
                >
                  <Icon name="PlusCircleIcon" size={14} />
                  + Brand
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200">
            <span className="w-2 h-2 rounded-full bg-green-500 sla-critical" />
            <span className="text-xs font-medium text-green-700">All systems live</span>
          </div>
          <Link href="/customer-support-desk" className="btn-secondary text-xs gap-1.5">
            <Icon name="TicketIcon" size={15} />
            Open Support Desk
          </Link>
        </div>
      </div>

      {/* Add Brand Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-foreground">Add New Brand</h3>
              <button onClick={() => { setShowAddModal(false); setNewBrandName(''); }} className="p-1 rounded-lg hover:bg-muted/50 transition-colors">
                <Icon name="XMarkIcon" size={18} className="text-muted-foreground" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">Add a new brand to your organisation's dashboard view.</p>
            <input
              type="text"
              value={newBrandName}
              onChange={e => setNewBrandName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddBrand()}
              placeholder="Brand name (e.g. 1Tech Logistics)"
              className="w-full px-3 py-2 rounded-lg border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 mb-4"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setShowAddModal(false); setNewBrandName(''); }} className="btn-secondary text-sm px-4 py-2">Cancel</button>
              <button
                onClick={handleAddBrand}
                disabled={!newBrandName.trim()}
                className="btn-primary text-sm px-4 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Add Brand
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}