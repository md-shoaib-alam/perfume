'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { api } from '../services/api';
import { MediaUploader } from '../components/MediaUploader';
import { useConfirm } from '../components/CustomConfirmModal';
import type { DiscoverySetConfig, Product } from '../types';

interface DiscoverySetPanelProps {
  products: Product[];
  loading: boolean;
}

interface FormState {
  id: string;
  name: string;
  description: string;
  price: string;
  mrp: string;
  minPicks: string;
  maxPicks: string;
  sampleSize: string;
  image: string;
  isActive: boolean;
  poolProductIds: string[];
}

const EMPTY_FORM: FormState = {
  id: '',
  name: 'Discovery Set',
  description: '',
  price: '',
  mrp: '',
  minPicks: '4',
  maxPicks: '4',
  sampleSize: '10ml',
  image: '',
  isActive: true,
  poolProductIds: []
};

const toForm = (config: DiscoverySetConfig): FormState => ({
  id: config.id,
  name: config.name,
  description: config.description,
  price: config.price ? String(config.price) : '',
  mrp: config.mrp ? String(config.mrp) : '',
  minPicks: String(config.minPicks),
  maxPicks: String(config.maxPicks),
  sampleSize: config.sampleSize,
  image: config.image,
  isActive: config.isActive,
  poolProductIds: config.poolProductIds
});

const inputClass =
  'w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#d6a750]';
const labelClass = 'block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5';

export const DiscoverySetPanel: React.FC<DiscoverySetPanelProps> = ({ products, loading }) => {
  const { showAlert } = useConfirm();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const config = await api.getDiscoverySet({ fresh: true });
      if (cancelled) return;
      if (config) setForm(toForm(config));
      setConfigLoaded(true);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setErrorMsg('');
    setForm((current) => ({ ...current, [key]: value }));
  };

  const poolProducts = useMemo(
    () =>
      form.poolProductIds
        .map((id) => products.find((p) => p.id === id))
        .filter(Boolean) as Product[],
    [form.poolProductIds, products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.subtitle || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const togglePick = (id: string) => {
    setForm((current) => ({
      ...current,
      poolProductIds: current.poolProductIds.includes(id)
        ? current.poolProductIds.filter((c) => c !== id)
        : [...current.poolProductIds, id]
    }));
    setErrorMsg('');
  };

  const validate = (): string => {
    const price = Math.round(Number(form.price) || 0);
    const minPicks = Math.floor(Number(form.minPicks) || 0);
    const maxPicks = Math.floor(Number(form.maxPicks) || 0);

    if (!form.name.trim()) return 'Give the set a name customers will recognise.';
    if (price <= 0) return 'Set a price above zero. This is the one price charged for the whole set.';
    if (minPicks < 1) return 'Minimum picks must be at least 1.';
    if (maxPicks < minPicks) return 'Maximum picks cannot be lower than minimum picks.';
    if (!form.sampleSize.trim()) return 'Enter the decant size, for example 10ml.';
    if (form.poolProductIds.length === 0) return 'Select at least one fragrance for the set.';
    if (form.poolProductIds.length < minPicks)
      return `Customers need ${minPicks} picks but only ${form.poolProductIds.length} fragrances are offered, so the set can never be completed.`;
    return '';
  };

  const handleSave = async () => {
    const problem = validate();
    if (problem) {
      setErrorMsg(problem);
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const payload: DiscoverySetConfig = {
        id: form.id,
        name: form.name.trim(),
        description: form.description.trim(),
        price: Math.round(Number(form.price) || 0),
        mrp: Math.round(Number(form.mrp) || 0),
        minPicks: Math.floor(Number(form.minPicks) || 1),
        maxPicks: Math.floor(Number(form.maxPicks) || 1),
        sampleSize: form.sampleSize.trim(),
        poolProductIds: form.poolProductIds,
        image: form.image,
        isActive: form.isActive
      };
      const saved = await api.saveDiscoverySet(payload);
      setForm(toForm(saved));
      await showAlert({
        title: 'Discovery Set Saved',
        message: `Customers can now build a set of ${saved.minPicks} to ${saved.maxPicks} fragrances at Rs.${saved.price.toLocaleString('en-IN')}.`,
        variant: 'success'
      });
    } catch (err: any) {
      const message = err?.message || 'Failed to save discovery set.';
      setErrorMsg(message);
      await showAlert({
        title: 'Save Failed',
        message,
        variant: 'danger'
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !configLoaded) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-semibold text-slate-400">
        Loading discovery set...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Discovery Set</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            One flat price for a decant set. Customers pick from the fragrances you offer here.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => update('isActive', e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 accent-[#c59b48]"
            />
            {form.isActive ? 'Live' : 'Hidden'}
          </label>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 bg-[#c59b48] hover:bg-[#b58b38] disabled:bg-slate-200 disabled:text-slate-400 text-black font-bold text-xs uppercase tracking-wider rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Discovery Set'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
          <svg className="w-4 h-4 mt-0.5 fill-none text-rose-600 shrink-0" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-9 9 9 9 0 019-9zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          <p className="text-xs text-rose-800 font-medium leading-relaxed">{errorMsg}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Configuration */}
        <div className="lg:col-span-5 space-y-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Set details</h3>

          <div>
            <label className={labelClass}>Set name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="Discovery Set"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
              placeholder="Four decanted fragrances at 10ml each. Wear them for a week, then order the full bottle you want."
              className={`${inputClass} resize-y`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Set price (Rs)</label>
              <input
                type="number"
                min={0}
                value={form.price}
                onChange={(e) => update('price', e.target.value)}
                placeholder="1499"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>MRP (optional)</label>
              <input
                type="number"
                min={0}
                value={form.mrp}
                onChange={(e) => update('mrp', e.target.value)}
                placeholder="1996"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Min picks</label>
              <input
                type="number"
                min={1}
                value={form.minPicks}
                onChange={(e) => update('minPicks', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Max picks</label>
              <input
                type="number"
                min={1}
                value={form.maxPicks}
                onChange={(e) => update('maxPicks', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Decant size</label>
              <input
                type="text"
                value={form.sampleSize}
                onChange={(e) => update('sampleSize', e.target.value)}
                placeholder="10ml"
                className={inputClass}
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Set both pick limits to the same number to require an exact count.
          </p>

          <div className="pt-1">
            <MediaUploader
              label="Cover image"
              value={form.image}
              onChange={(url) => update('image', url)}
              helperText="Shown at the top of the discovery set page. Leave empty to show the picks only."
            />
          </div>
        </div>

        {/* Product pool picker */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Fragrances offered
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-slate-500">
                  {form.poolProductIds.length} selected
                </span>
                {form.poolProductIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => update('poolProductIds', [])}
                    className="text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search the catalogue..."
              className={`${inputClass} mt-3`}
            />
          </div>

          {poolProducts.length > 0 && (
            <div className="px-5 py-3.5 bg-[#faf9f6] border-b border-slate-200">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                In this set
              </p>
              <div className="flex flex-wrap gap-2">
                {poolProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => togglePick(product.id)}
                    className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-full pl-1 pr-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-rose-300 transition-colors cursor-pointer max-w-[220px]"
                  >
                    <span className="relative w-5 h-5 rounded-full overflow-hidden bg-slate-100 shrink-0">
                      <Image src={product.image} alt="" fill sizes="20px" className="object-cover" />
                    </span>
                    <span className="truncate">{product.name}</span>
                    <svg className="w-3 h-3 text-slate-400 shrink-0 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
            {products.length === 0 ? (
              <div className="p-10 text-center text-xs font-semibold text-slate-400">
                No fragrances in the catalogue yet. Add products first.
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-10 text-center text-xs font-semibold text-slate-400">
                No fragrances match &quot;{search}&quot;.
              </div>
            ) : (
              filteredProducts.map((product) => {
                const picked = form.poolProductIds.includes(product.id);
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => togglePick(product.id)}
                    className={`w-full flex items-center gap-3 p-3 text-left transition-colors cursor-pointer ${
                      picked ? 'bg-amber-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        picked ? 'bg-[#c59b48] border-[#c59b48]' : 'bg-white border-slate-300'
                      }`}
                    >
                      {picked && (
                        <svg className="w-3 h-3 fill-none text-white" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        </svg>
                      )}
                    </span>
                    <span className="relative w-10 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      <Image src={product.image} alt="" fill sizes="40px" className="object-cover" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-xs font-bold text-slate-900 truncate">
                        {product.name}
                      </span>
                      <span className="block text-[10.5px] text-slate-500 truncate">
                        {product.subtitle || product.category || 'Extrait de Parfum'}
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 shrink-0">
                      Rs.{product.price.toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
