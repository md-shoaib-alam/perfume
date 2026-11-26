'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { AnnouncementBar } from '../components/AnnouncementBar';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { useCart } from '../hooks/useCart';
import { api } from '../services/api';
import { getProductSlug } from '../utils/slug';
import { isProductSoldOut } from '@/lib/pricing';
import type { DiscoveryPick, DiscoverySetConfig, Product } from '../types';

const CartDrawer = dynamic(() => import('../components/CartDrawer').then((m) => m.CartDrawer), { ssr: false });
const MenuDrawer = dynamic(() => import('../components/MenuDrawer').then((m) => m.MenuDrawer), { ssr: false });
const AuthModal = dynamic(() => import('../auth/AuthModal').then((m) => m.AuthModal), { ssr: false });

export default function DiscoverySetPage() {
  const router = useRouter();
  const { cartItems, isCartOpen, setIsCartOpen, removeItem, updateQuantity, clearCart, totalCartCount, addDiscoverySet } = useCart();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [searchQuery, setSearchQuery] = useState('');

  const [set, setSet] = useState<DiscoverySetConfig | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [detailIndex, setDetailIndex] = useState(0);
  const [detailDragStart, setDetailDragStart] = useState<number | null>(null);
  const [detailDragOffset, setDetailDragOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [config, catalogue] = await Promise.all([
          api.getDiscoverySet(),
          api.getProducts().catch(() => [])
        ]);
        if (cancelled) return;
        setSet(config);
        setProducts(catalogue || []);
      } catch (err) {
        console.warn('Failed to load discovery set:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // A set already sitting in the bag has to survive a refresh: the picks live on
  // the cart line, so the builder seeds from it instead of starting empty.
  const seededRef = useRef(false);
  useEffect(() => {
    if (loading || !set || seededRef.current) return;
    seededRef.current = true;

    const baggedLine = cartItems.find((item) => item.setId === set.id);
    if (!baggedLine?.picks?.length) return;

    const validIds = baggedLine.picks
      .map((pick) => pick.productId)
      .filter((id) => set.poolProductIds.includes(id))
      .slice(0, set.maxPicks);

    if (validIds.length > 0) setSelectedIds(validIds);
  }, [loading, set, cartItems]);

  const closeIntro = () => {
    setIntroOpen(false);
    try {
      localStorage.setItem('bb_discovery_intro_seen', '1');
    } catch {
      // Storage disabled: the popup still closes, it will simply show again next visit.
    }
  };

  useEffect(() => {
    if (!detailProduct && !introOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (detailProduct) setDetailProduct(null);
      else closeIntro();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailProduct, introOpen]);

  const detailSlides = useMemo(() => {
    if (!detailProduct) return [];
    return Array.from(
      new Set([detailProduct.image, ...(detailProduct.showcaseImages || [])].filter(Boolean))
    );
  }, [detailProduct]);

  const openDetail = (product: Product) => {
    setDetailProduct(product);
    setDetailIndex(0);
    setDetailDragStart(null);
    setDetailDragOffset(0);
  };

  const closeDetail = () => setDetailProduct(null);

  const goDetailSlide = (next: number) =>
    setDetailIndex(Math.max(0, Math.min(detailSlides.length - 1, next)));

  const handleDetailTouchStart = (e: React.TouchEvent) => {
    setDetailDragStart(e.touches[0].clientX);
  };

  const handleDetailTouchMove = (e: React.TouchEvent) => {
    if (detailDragStart === null) return;
    setDetailDragOffset(e.touches[0].clientX - detailDragStart);
  };

  const handleDetailTouchEnd = () => {
    if (detailDragStart === null) return;
    if (detailDragOffset < -45) goDetailSlide(detailIndex + 1);
    else if (detailDragOffset > 45) goDetailSlide(detailIndex - 1);
    setDetailDragStart(null);
    setDetailDragOffset(0);
  };

  const poolProducts = useMemo(() => {
    if (!set || set.poolProductIds.length === 0) return [];
    return set.poolProductIds
      .map((id) => products.find((p) => p.id === id))
      .filter(Boolean) as Product[];
  }, [set, products]);

  const selectedProducts = useMemo(
    () => selectedIds.map((id) => poolProducts.find((p) => p.id === id)).filter(Boolean) as Product[],
    [selectedIds, poolProducts]
  );

  const isSetLive = Boolean(set && set.isActive && set.price > 0 && poolProducts.length > 0);
  const maxPicks = set?.maxPicks ?? 1;
  const minPicks = set?.minPicks ?? 1;
  const atMax = selectedIds.length >= maxPicks;
  const canAdd = selectedIds.length >= minPicks && selectedIds.length <= maxPicks;

  const toggleProduct = (id: string) => {
    setAdded(false);
    setSelectedIds((current) => {
      if (current.includes(id)) return current.filter((c) => c !== id);
      if (current.length >= maxPicks) return current;
      return [...current, id];
    });
  };

  const clearSelection = () => {
    setAdded(false);
    setSelectedIds([]);
  };

  const handleAddToBag = () => {
    if (!set || !canAdd) return;
    const picks: DiscoveryPick[] = selectedProducts.map((p) => ({
      productId: p.id,
      name: p.name,
      image: p.image,
      size: set.sampleSize
    }));
    const addedOk = addDiscoverySet(set, picks, 1);
    if (addedOk) setAdded(true);
  };

  useEffect(() => {
    if (loading || !isSetLive) return;
    try {
      if (!localStorage.getItem('bb_discovery_intro_seen')) setIntroOpen(true);
    } catch {
      setIntroOpen(true);
    }
  }, [loading, isSetLive]);

  const shell = (children: React.ReactNode) => (
    <main className="flex-1">{children}</main>
  );

  return (
    <>
      <title>Discovery Set – BakhoorBliss Luxury Perfumery</title>
      <meta name="description" content="Build a discovery set of decanted luxury fragrances. Choose the number of samples offered and wear them before committing to a full bottle." />
      <link rel="canonical" href="https://bakhoorbliss.in/discovery-set" />
      <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
      <div className="min-h-screen bg-white text-slate-900 flex flex-col font-sans selection:bg-[#caa04c]/20">
        <AnnouncementBar />

        <Navbar
          cartCount={totalCartCount}
          onOpenCart={() => setIsCartOpen(!isCartOpen)}
          onOpenMenu={() => setIsMenuOpen(true)}
          isCartOpen={isCartOpen}
          isMenuOpen={isMenuOpen}
          onOpenAuth={() => {
            setAuthMode('signin');
            setIsAuthOpen(true);
          }}
          onOpenAccount={() => router.push('/account')}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSearchSubmit={(q) => {
            if (q.trim()) router.push(`/collections/all?q=${encodeURIComponent(q.trim())}`);
          }}
        />

        <CartDrawer
          isOpen={isCartOpen}
          onClose={() => setIsCartOpen(false)}
          cartItems={cartItems}
          onRemoveItem={removeItem}
          onUpdateQuantity={updateQuantity}
          onClearCart={clearCart}
          onOpenAuth={(mode) => {
            setAuthMode(mode || 'signin');
            setIsAuthOpen(true);
          }}
        />

        <MenuDrawer
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          cartCount={totalCartCount}
          onOpenCart={() => setIsCartOpen(true)}
          onOpenAuth={(mode) => {
            setAuthMode(mode || 'signin');
            setIsAuthOpen(true);
          }}
          onOpenAccount={() => router.push('/account')}
        />

        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => setIsAuthOpen(false)}
          initialMode={authMode}
        />

        {loading ? (
          shell(
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
              <div className="h-3 w-24 bg-slate-200 rounded-full animate-pulse" />
              <div className="h-10 w-2/3 bg-slate-200 rounded-lg mt-5 animate-pulse" />
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mt-10">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-2xl p-3">
                    <div className="aspect-[3/4] bg-slate-100 rounded-xl animate-pulse" />
                    <div className="h-3 w-3/4 bg-slate-100 rounded mt-3 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          )
        ) : !isSetLive || !set ? (
          shell(
            <div className="max-w-2xl mx-auto px-4 sm:px-6 py-24 text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-amber-50 border border-amber-200/60 flex items-center justify-center">
                <svg className="w-7 h-7 fill-none text-[#caa04c]" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
              <h1 className="font-serif text-2xl sm:text-3xl text-slate-900 mt-6">
                No discovery set available yet
              </h1>
              <p className="text-sm text-slate-500 mt-3 leading-relaxed">
                Our sample sets are being composed. In the meantime, browse the full catalogue.
              </p>
              <Link
                href="/collections/all"
                className="inline-block mt-7 px-7 py-3 bg-[#222222] hover:bg-slate-900 text-white text-xs uppercase font-bold tracking-widest rounded-lg transition-colors"
              >
                Shop All
              </Link>
            </div>
          )
        ) : (
          shell(
            <>
              <div className="max-w-[1680px] mx-auto px-3 sm:px-6 lg:px-8 pt-8 pb-4 sm:pt-10 sm:pb-5">
                <h1 className="font-serif text-2xl sm:text-4xl md:text-5xl lg:text-5xl font-normal text-slate-900 tracking-tight text-center">
                  {set.name}
                </h1>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-2.5">
                  <span className="text-xl sm:text-2xl font-bold text-slate-900">
                    Rs.{set.price.toLocaleString('en-IN')}
                  </span>
                  {set.mrp > set.price && (
                    <span className="text-xs text-slate-400 line-through">
                      Rs.{set.mrp.toLocaleString('en-IN')}
                    </span>
                  )}
                  <span className="text-[12.5px] text-slate-600 font-medium">
                    {minPicks === maxPicks ? `any ${maxPicks} fragrances` : `${minPicks}–${maxPicks} fragrances`}
                  </span>
                </div>
                {set.description && (
                  <p className="text-[11.5px] sm:text-sm text-slate-600 leading-relaxed max-w-2xl mx-auto mt-2.5 text-center">
                    {set.description}
                  </p>
                )}
              </div>

              {selectedProducts.length > 0 && (
                <div className="sticky top-[56px] sm:top-[64px] z-20 bg-white/95 backdrop-blur-xs border-y border-slate-200">
                  <div className="max-w-[1680px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 shrink-0">
                        In your set
                      </p>

                      <div className="min-w-0 overflow-x-auto">
                        <div className="flex items-center gap-2 w-max">
                          {selectedProducts.map((product) => (
                            <div
                              key={product.id}
                              className="flex items-center gap-2 bg-white border border-slate-200 rounded-full pl-1 pr-1 py-1 shrink-0 max-w-[230px] shadow-2xs"
                            >
                              <button
                                type="button"
                                onClick={() => openDetail(product)}
                                className="flex items-center gap-2 min-w-0 cursor-pointer"
                              >
                                <span className="relative w-7 h-7 rounded-full overflow-hidden bg-slate-100 shrink-0 ring-1 ring-[#caa04c]/25">
                                  <Image src={product.image} alt="" fill sizes="28px" className="object-cover" />
                                </span>
                                <span className="text-[11.5px] font-semibold text-slate-800 truncate">
                                  {product.name}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleProduct(product.id)}
                                aria-label={`Remove ${product.name} from set`}
                                title={`Remove ${product.name}`}
                                className="w-5 h-5 rounded-full bg-slate-50 border border-slate-200 text-slate-500 hover:border-rose-300 hover:text-rose-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                              >
                                <svg className="w-2.5 h-2.5 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={clearSelection}
                        className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        Clear all
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="max-w-[1680px] mx-auto px-3 sm:px-6 lg:px-8 pb-32">
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-5 lg:gap-6">
                  {poolProducts.map((product) => {
                    const isSelected = selectedIds.includes(product.id);
                    const unavailable = isProductSoldOut(product, set.sampleSize);
                    const canToggle = isSelected || (!unavailable && !atMax);
                    const addButtonTitle = isSelected
                      ? 'Remove from set'
                      : unavailable
                        ? 'Out of stock'
                        : atMax
                          ? `Maximum ${maxPicks} fragrances selected`
                          : 'Add to set';

                    return (
                      <div
                        key={product.id}
                        className={`bg-white rounded-2xl border p-2.5 transition-colors flex flex-col ${
                          isSelected
                            ? 'border-[#caa04c] shadow-sm'
                            : 'border-slate-200 hover:border-slate-300'
                        } ${unavailable ? 'opacity-60' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => openDetail(product)}
                          aria-label={`View ${product.name} details`}
                          className="relative block w-full aspect-[3/4] rounded-xl overflow-hidden bg-slate-50 border border-slate-100 cursor-pointer"
                        >
                          <Image
                            src={product.image}
                            alt={product.name}
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                            loading="lazy"
                            decoding="async"
                            className="object-cover"
                          />
                          {isSelected && (
                            <span className="absolute top-2 left-2 h-7 px-2 rounded-full bg-[#caa04c] text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-sm">
                              <svg className="w-3 h-3 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                              </svg>
                              <span>{selectedIds.indexOf(product.id) + 1}</span>
                            </span>
                          )}
                          {unavailable && (
                            <span className="absolute inset-x-2 bottom-2 text-[9px] font-bold uppercase tracking-wider text-center bg-white/95 text-slate-700 border border-slate-200 rounded py-1">
                              Unavailable
                            </span>
                          )}
                        </button>

                        <p className="font-serif text-[13px] sm:text-sm text-slate-900 mt-2.5 leading-snug">
                          <button
                            type="button"
                            onClick={() => openDetail(product)}
                            className="text-left line-clamp-2 hover:text-[#b88f3e] transition-colors cursor-pointer"
                          >
                            {product.name}
                          </button>
                        </p>
                        <p className="text-[10.5px] text-slate-500 mt-0.5 truncate">
                          {product.subtitle || 'Extrait de Parfum'}
                        </p>

                        <div className="mt-auto pt-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleProduct(product.id)}
                            disabled={!canToggle}
                            aria-pressed={isSelected}
                            title={addButtonTitle}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors ${
                              isSelected
                                ? 'bg-[#caa04c] text-white hover:bg-[#b88f3e]'
                                : 'bg-[#d6a750] text-white hover:bg-[#c49232]'
                            } disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer`}
                          >
                            {isSelected ? (
                              <svg className="w-3 h-3 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.8}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M18 12H6" />
                              </svg>
                            ) : (
                              <svg className="w-3 h-3 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                              </svg>
                            )}
                            <span>{isSelected ? 'Remove' : 'Add to Set'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openDetail(product)}
                            className="shrink-0 px-2.5 py-2 rounded-lg border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:border-[#caa04c] hover:text-[#b88f3e] transition-colors cursor-pointer"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sticky selection bar */}
              <div className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
                <div className="max-w-[1680px] mx-auto px-3.5 sm:px-6 lg:px-8 py-3.5 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {selectedIds.length} of {maxPicks} selected
                      </span>
                      {!canAdd && (
                        <span className="text-[10.5px] text-slate-500 truncate">
                          {atMax ? 'Set complete' : `Select ${minPicks - selectedIds.length} more`}
                        </span>
                      )}
                    </div>
                    <div className="h-1 rounded-full bg-slate-100 mt-1.5 overflow-hidden">
                      <div
                        className="h-full bg-[#caa04c] transition-all duration-300"
                        style={{ width: `${Math.min(100, (selectedIds.length / maxPicks) * 100)}%` }}
                      />
                    </div>
                    {added && (
                      <p className="text-[10.5px] text-emerald-700 mt-1.5">
                        Added to your bag. Adjust the count and add again to replace it.
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleAddToBag}
                    disabled={!canAdd}
                    className="px-5 sm:px-7 py-3 bg-[#d6a750] text-white text-[11px] uppercase font-bold tracking-widest rounded-lg transition-colors shrink-0 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed hover:bg-[#c49232] cursor-pointer"
                  >
                    Add Set · Rs.{(set.price).toLocaleString('en-IN')}
                  </button>
                </div>
              </div>

              {introOpen && set && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                  onClick={closeIntro}
                  role="dialog"
                  aria-modal="true"
                  aria-label="How the discovery set works"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md relative overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={closeIntro}
                      aria-label="Close"
                      className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <svg className="w-4 h-4 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>

                    <div className="px-6 pt-7 pb-6 text-center">
                      <span className="inline-block text-[10px] font-bold tracking-[0.2em] text-[#b88f3e] uppercase">
                        Discovery Set
                      </span>
                      <h2 className="font-serif text-2xl text-slate-900 mt-2 leading-tight">
                        Try four. Pay one price.
                      </h2>
                      <p className="text-[12.5px] text-slate-600 leading-relaxed mt-2.5">
                        Choose {minPicks === maxPicks ? `${maxPicks} fragrances` : `${minPicks} to ${maxPicks} fragrances`} and we decant each into {set.sampleSize}. One price covers the whole set.
                      </p>

                      <div className="mt-5 space-y-3 text-left">
                        {[
                          ['Choose', `Tap Add to Set on any ${maxPicks} fragrances below`],
                          ['Pay once', `Rs.${set.price.toLocaleString('en-IN')} for the complete set`],
                          ['Then commit', 'Order the full bottle of the one you reach for']
                        ].map(([step, detail], idx) => (
                          <div key={step} className="flex items-start gap-3">
                            <span className="w-6 h-6 rounded-full bg-[#faf9f6] border border-amber-200/70 text-[11px] font-bold text-[#b88f3e] flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <p className="text-[12.5px] text-slate-700 leading-snug">
                              <span className="font-bold text-slate-900">{step}.</span> {detail}
                            </p>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={closeIntro}
                        className="w-full mt-6 py-3.5 bg-[#d6a750] hover:bg-[#c49232] text-white text-[11px] font-bold uppercase tracking-widest rounded-lg transition-colors cursor-pointer"
                      >
                        Start choosing
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {detailProduct && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                  onClick={() => setDetailProduct(null)}
                  role="dialog"
                  aria-modal="true"
                  aria-label={`${detailProduct.name} details`}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] overflow-y-auto relative"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailProduct(null)}
                      aria-label="Close details"
                      className="absolute top-3.5 right-3.5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <svg className="w-4 h-4 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 p-4">
                      <div>
                        <div
                          className="relative aspect-square rounded-xl overflow-hidden bg-slate-50 border border-slate-100 touch-pan-y"
                          onTouchStart={handleDetailTouchStart}
                          onTouchMove={handleDetailTouchMove}
                          onTouchEnd={handleDetailTouchEnd}
                        >
                          <div
                            className="flex h-full will-change-transform"
                            style={{
                              width: `${Math.max(1, detailSlides.length) * 100}%`,
                              transform: `translateX(calc(-${(detailIndex * 100) / Math.max(1, detailSlides.length)}% + ${detailDragOffset}px))`,
                              transition: detailDragStart === null
                                ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)'
                                : 'none'
                            }}
                          >
                            {detailSlides.map((src, idx) => (
                              <div
                                key={`${src}-${idx}`}
                                className="h-full relative overflow-hidden flex-shrink-0"
                                style={{ width: `${100 / Math.max(1, detailSlides.length)}%` }}
                              >
                                <Image
                                  src={src}
                                  alt={`${detailProduct.name} view ${idx + 1}`}
                                  fill
                                  sizes="(max-width: 640px) 92vw, (max-width: 1024px) 33vw, 25vw"
                                  loading={idx === 0 ? 'eager' : 'lazy'}
                                  decoding="async"
                                  className="object-cover"
                                />
                              </div>
                            ))}
                          </div>

                          {detailSlides.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() => goDetailSlide(detailIndex - 1)}
                                disabled={detailIndex === 0}
                                aria-label="Previous image"
                                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 border border-slate-200 text-slate-700 hover:text-[#b88f3e] hover:border-[#caa04c] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <svg className="w-4 h-4 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                                </svg>
                              </button>
                              <button
                                type="button"
                                onClick={() => goDetailSlide(detailIndex + 1)}
                                disabled={detailIndex >= detailSlides.length - 1}
                                aria-label="Next image"
                                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/95 border border-slate-200 text-slate-700 hover:text-[#b88f3e] hover:border-[#caa04c] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <svg className="w-4 h-4 fill-none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                                </svg>
                              </button>
                            </>
                          )}
                        </div>

                        {detailSlides.length > 1 && (
                          <div className="flex items-center justify-center gap-1.5 mt-3">
                            {detailSlides.map((_, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => goDetailSlide(idx)}
                                aria-label={`View image ${idx + 1}`}
                                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                  idx === detailIndex
                                    ? 'w-5 bg-[#caa04c]'
                                    : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col">
                        <p className="text-[11.5px] font-semibold text-[#b88f3e] leading-snug">
                          Choose {minPicks === maxPicks ? `${maxPicks} fragrances` : `${minPicks} to ${maxPicks} fragrances`} and pay one price for the set
                        </p>
                        <h2 className="font-serif text-xl sm:text-2xl text-slate-900 mt-1.5 leading-tight">
                          {detailProduct.name}
                        </h2>
                        <p className="text-xs text-slate-500 mt-1">{detailProduct.subtitle || 'Extrait de Parfum'}</p>

                        {detailProduct.description && (
                          <p className="text-[12.5px] text-slate-600 leading-relaxed mt-2.5 line-clamp-2">
                            {detailProduct.description}
                          </p>
                        )}

                        <div className="mt-3.5 space-y-2">
                          {([
                            ['Top notes', detailProduct.notes?.top],
                            ['Heart notes', detailProduct.notes?.heart],
                            ['Base notes', detailProduct.notes?.base]
                          ] as const).map(([tier, notes]) =>
                            notes && notes.length > 0 ? (
                              <div key={tier}>
                                <p className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">{tier}</p>
                                <div className="flex flex-wrap gap-1.5 mt-0.5">
                                  {notes.map((note) => (
                                    <span
                                      key={note}
                                      className="px-2 py-0.5 rounded-full bg-[#faf9f6] border border-amber-200/50 text-[10.5px] text-slate-700"
                                    >
                                      {note}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ) : null
                          )}
                        </div>

                        <div className="mt-auto pt-4 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              toggleProduct(detailProduct.id);
                              closeDetail();
                            }}
                            disabled={
                              !selectedIds.includes(detailProduct.id) &&
                              (isProductSoldOut(detailProduct, set.sampleSize) || atMax)
                            }
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors ${
                              selectedIds.includes(detailProduct.id)
                                ? 'bg-[#caa04c] text-white hover:bg-[#b88f3e]'
                                : 'bg-[#d6a750] text-white hover:bg-[#c49232]'
                            } disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer`}
                          >
                            {selectedIds.includes(detailProduct.id) ? 'Remove from Set' : 'Add to Set'}
                          </button>
                          <Link
                            href={`/products/${getProductSlug(detailProduct)}`}
                            onClick={() => setDetailProduct(null)}
                            className="shrink-0 px-3.5 py-3 rounded-lg border border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600 hover:border-[#caa04c] hover:text-[#b88f3e] transition-colors"
                          >
                            Full page
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )
        )}

        <Footer />
      </div>
    </>
  );
}
