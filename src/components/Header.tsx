'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import SearchOverlay from './SearchOverlay';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { DEFAULT_HEADER, safeHref, type HeaderContent } from '@/lib/homepage-content';

interface NavItem {
  label: string;
  href?: string;
  children?: NavItem[];
  hasDropdown?: boolean;
}

const baseNavItems: NavItem[] = [
  { label: 'Bestsellers', href: '/shop?isBestseller=true' },
  { label: 'New Arrival', href: '/shop?isNew=true' },
  { label: 'Our Collection', href: '/collections' },
  {
    label: 'Attar Collection',
    hasDropdown: true,
    children: [
      { label: 'Men', href: '/shop?type=attar&gender=men' },
      { label: 'Women', href: '/shop?type=attar&gender=women' },
      { label: 'Unisex', href: '/shop?type=attar&gender=unisex' },
    ],
  },
  {
    label: 'Perfumes Collection',
    hasDropdown: true,
    children: [
      { label: 'Men', href: '/shop?type=perfume&gender=men' },
      { label: 'Women', href: '/shop?type=perfume&gender=women' },
      { label: 'Unisex', href: '/shop?type=perfume&gender=unisex' },
    ],
  },
  { label: 'Deals', href: '/bundles' },
  { label: 'Blog', href: '/blog' },
];

const topLinks = [
  { href: '/about', label: 'About Us' },
  { href: '/contact', label: 'Contact Us' },
  { href: '/contact?faq=true', label: 'FAQs' },
];

const DEFAULT_SOCIALS = DEFAULT_HEADER.socials

interface HeaderProps {
  content?: HeaderContent
  /** Links for things added in the admin panel. */
  navLinks?: NavItem[]
}

export default function Header({ content = DEFAULT_HEADER, navLinks = [] }: HeaderProps) {
  const navItems = [baseNavItems[0], baseNavItems[1], ...navLinks, ...baseNavItems.slice(2)]
  const socials = content.socials?.length ? content.socials : DEFAULT_SOCIALS
  const announcementText = content.announcementText || DEFAULT_HEADER.announcementText
  const announcementHref = content.announcementHref
    ? safeHref(content.announcementHref, "")
    : ""
  const { totalItems, setIsCartOpen } = useCart();
  const { user } = useAuth();
  const router = useRouter();

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [attarOpen, setAttarOpen] = useState(false);
  const [perfumeOpen, setPerfumeOpen] = useState(false);
  const [mobileAttarOpen, setMobileAttarOpen] = useState(false);
  const [mobilePerfumeOpen, setMobilePerfumeOpen] = useState(false);
  const [isClient, setIsClient] = useState(false);

  const attarRef = useRef<HTMLDivElement>(null);
  const perfumeRef = useRef<HTMLDivElement>(null);
  const dropdownTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsClient(true);
  }, []);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (attarRef.current && !attarRef.current.contains(event.target as Node)) {
        setAttarOpen(false);
      }
      if (perfumeRef.current && !perfumeRef.current.contains(event.target as Node)) {
        setPerfumeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const query = formData.get('q')?.toString().trim();
    if (query) {
      router.push(`/shop?q=${encodeURIComponent(query)}`);
    }
  };

  const openDropdown = useCallback((setOpen: (v: boolean) => void) => {
    if (dropdownTimeoutRef.current) clearTimeout(dropdownTimeoutRef.current);
    setOpen(true);
  }, []);

  const closeDropdown = useCallback((setOpen: (v: boolean) => void) => {
    dropdownTimeoutRef.current = setTimeout(() => setOpen(false), 150);
  }, []);

  return (
    <>
      {/* Announcement Bar */}
      <div className='hidden md:flex bg-primary text-primary-foreground h-12 items-center'>
        <div className='w-full container-custom'>
          <div className='flex items-center justify-between text-sm'>
            <nav className='hidden md:flex items-center gap-5'>
              {topLinks.map((link, i) => (
                <React.Fragment key={link.href}>
                  <Link
                    href={link.href}
                    className='text-primary-foreground/80 hover:text-primary-foreground transition-colors duration-200 font-light tracking-wide'
                  >
                    {link.label}
                  </Link>
                  {i < 2 && <span className='text-primary-foreground/40'>|</span>}
                </React.Fragment>
              ))}
            </nav>

            <div className='flex items-center gap-3 md:gap-4'>
              {socials.map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className='w-11 h-11 -mx-3 flex items-center justify-center text-primary-foreground/80 hover:text-primary-foreground transition-all duration-200'
                  aria-label={social.label}
                  title={social.label}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={social.icon}
                    alt={social.label}
                    width={18}
                    height={18}
                    className='w-[18px] h-[18px] invert opacity-80 hover:opacity-100 transition-opacity'
                  />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Announcement Bar - Sliding */}
      <div className='bg-primary text-primary-foreground py-1.5 md:py-2.5 overflow-hidden'>
        <div className='flex whitespace-nowrap animate-[marquee_8s_linear_infinite]'>
          {Array.from({ length: 6 }).map((_, i) => (
            <span
              key={i}
              className='inline-block px-8 text-xs md:text-sm font-semibold uppercase tracking-[0.12em] md:tracking-[0.3em]'
            >
              {announcementHref ? (
                <Link
                  href={announcementHref}
                  className='hover:underline'
                  tabIndex={i === 0 ? 0 : -1}
                  aria-hidden={i === 0 ? undefined : true}
                >
                  {announcementText}
                </Link>
              ) : (
                announcementText
              )}
            </span>
          ))}
        </div>
      </div>

{/* TIER 1: TOP HEADER - Sticky */}
      <header className={`sticky top-0 z-50 h-[72px] md:h-48 transition-all duration-300 ${scrolled ? 'bg-black/95 backdrop-blur-sm' : 'bg-black'} border-b border-white/10`}>
        <div className='container-custom grid grid-cols-[1fr_auto_1fr] items-center h-full px-2 md:px-8'>
          {/* LEFT: Search - Desktop Input / Mobile Button */}
          <div className='flex items-center justify-start'>
            {/* Desktop Search Input */}
            <form onSubmit={handleSearchSubmit} className='hidden md:flex items-center'>
              <div className='relative'>
                <svg className='absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40' fill='none' viewBox='0 0 24 24' stroke='currentColor' aria-hidden="true">
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z' />
                </svg>
                <input
                  type="search"
                  name="q"
                  placeholder="Search fragrances..."
                  className='bg-white/5 border border-white/10 text-white placeholder-white/40 focus:border-gold focus:ring-1 focus:ring-gold/20 rounded-lg pl-10 pr-4 py-2 w-64 md:w-80 transition-colors duration-200'
                  aria-label="Search fragrances"
                />
              </div>
            </form>

            {/* Mobile Search Button */}
            <Button
              variant="ghost"
              size="icon"
              className='md:hidden text-white/80 hover:text-gold h-11 w-11'
              onClick={() => setSearchOpen(true)}
              aria-label='Search'
            >
              <svg className='w-6 h-6' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z' />
              </svg>
            </Button>
          </div>

          {/* CENTER: Logo - Perfectly Centered via Grid */}
          <Link href='/' className='justify-self-center flex-shrink-0' aria-label='SAFARI Perfumes Home'>
            <Image
              src='/logo.webp'
              alt='SAFARI Logo'
              width={352}
              height={112}
                priority
              className='h-16 md:h-40 w-auto object-contain'
            />
          </Link>

          {/* RIGHT: Profile + Cart (+ Mobile Menu) */}
          <div className='flex items-center justify-end md:gap-4'>
            {/* Cart */}
            <Button
              variant="ghost"
              size="icon"
              className='relative text-white/80 hover:text-gold h-11 w-11'
              onClick={() => setIsCartOpen(true)}
              aria-label='Cart'
            >
              <svg className='w-6 h-6' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z' />
              </svg>
              {isClient && totalItems > 0 && (
                <span className='absolute top-0 right-0 w-5 h-5 bg-gold text-black text-xs font-bold rounded-full flex items-center justify-center'>
                  {totalItems > 99 ? '99+' : totalItems}
                </span>
              )}
            </Button>

            {/* Profile / Account */}
            <Link href={user ? '/account' : '/login'} aria-label='Account' className='w-11 h-11 flex items-center justify-center text-white/80 hover:text-gold transition-colors'>
              <svg className='w-6 h-6' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' />
              </svg>
            </Link>

            {/* Menu Button */}
            <Button
              variant="ghost"
              size="icon"
              className='xl:hidden text-white/80 hover:text-gold h-11 w-11'
              onClick={() => setMenuOpen(true)}
              aria-label='Menu'
            >
              <svg className='w-6 h-6' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M4 6h16M4 12h16M4 18h16' />
              </svg>
            </Button>
          </div>
        </div>
      </header>

      {/* TIER 2: NAV BAR - Fixed Height, Not Sticky (hidden below xl, links are in hamburger drawer) */}
      <nav className='hidden xl:block bg-black border-b border-white/10' aria-label="Main navigation">
        <div className='container-custom flex items-center justify-center gap-2 md:gap-4 px-4 md:px-8 py-2'>
          {navItems.map((item) => {
            if (item.hasDropdown && item.children) {
              const isAttar = item.label === 'Attar Collection';
              const isOpen = isAttar ? attarOpen : perfumeOpen;
              const setOpen = isAttar ? setAttarOpen : setPerfumeOpen;
              const ref = isAttar ? attarRef : perfumeRef;

              return (
                <div
                  key={item.label}
                  ref={ref}
                  className='relative flex-shrink-0'
                  onMouseEnter={() => openDropdown(setOpen)}
                  onMouseLeave={() => closeDropdown(setOpen)}
                >
                  <button
                    className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium uppercase tracking-wider text-white/80 hover:text-gold transition-colors duration-200 relative whitespace-nowrap ${isOpen ? 'text-gold' : ''}`}
                    aria-haspopup="true"
                    aria-expanded={isOpen}
                    aria-label={item.label}
                  >
                    {item.label}
                    <svg
                      className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      fill='none'
                      viewBox='0 0 24 24'
                      stroke='currentColor'
                      aria-hidden="true"
                    >
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                    </svg>
                  </button>

                  {/* Dropdown */}
                  {isOpen && (
                    <div className='absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-52 bg-black border border-white/10 rounded-lg shadow-xl py-1.5 z-50 animate-fade-in'>
                      {item.children!.map((child) => (
                        <Link
                          key={child.href}
                          href={child.href!}
                          className='block px-4 py-2.5 text-sm text-white/80 hover:text-gold hover:bg-white/5 transition-colors duration-200 whitespace-nowrap'
                        >
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.label}
                href={item.href!}
                className='flex-shrink-0 px-3 py-2 text-sm font-medium uppercase tracking-wider text-white/80 hover:text-gold transition-colors duration-200 relative after:absolute after:bottom-1.5 after:left-1/2 after:-translate-x-1/2 after:w-0 after:h-0.5 after:bg-gold after:transition-all after:duration-300 hover:after:w-3/4 whitespace-nowrap'
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* MOBILE DRAWER */}
<Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-[350px] max-w-[90vw] p-0 bg-black [&_[data-slot=sheet-close]]:text-white">
          <div className='flex flex-col h-full'>
            {/* Drawer Header */}
            <div className='flex items-center justify-between px-6 py-4 border-b border-white/10'>
              <h2 className='text-xl font-serif font-bold tracking-[0.3em] text-white'>MENU</h2>
            </div>

            {/* Mobile Search in Drawer */}
            <form onSubmit={(e) => { handleSearchSubmit(e); setMenuOpen(false); }} className='px-6 py-4 border-b border-white/10'>
              <div className='relative'>
                <svg className='absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40' fill='none' viewBox='0 0 24 24' stroke='currentColor' aria-hidden="true">
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z' />
                </svg>
                <input
                  type="search"
                  name="q"
                  placeholder="Search fragrances..."
                  className='bg-white/5 border border-white/10 text-white placeholder-white/40 focus:border-gold focus:ring-1 focus:ring-gold/20 rounded-lg pl-10 pr-4 py-3 text-base w-full transition-colors duration-200'
                  aria-label="Search fragrances"
                />
              </div>
            </form>

            {/* Navigation in Drawer */}
            <nav className='flex-1 px-6 py-2 overflow-y-auto' aria-label='Menu'>
              {navItems.map((item) => {
                if (item.hasDropdown && item.children) {
                  const isAttar = item.label === 'Attar Collection';
                  const isOpen = isAttar ? mobileAttarOpen : mobilePerfumeOpen;
                  const setOpen = isAttar ? setMobileAttarOpen : setMobilePerfumeOpen;

                  return (
                    <div key={item.label} className='border-b border-white/10'>
                      <button
                        onClick={() => setOpen(!isOpen)}
                        className='w-full flex items-center justify-between min-h-[52px] text-base text-white hover:text-gold transition-colors font-medium'
                        aria-expanded={isOpen}
                      >
                        <span>{item.label}</span>
                        <svg
                          className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                          fill='none'
                          viewBox='0 0 24 24'
                          stroke='currentColor'
                        >
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                        </svg>
                      </button>
                      <div className={`overflow-hidden transition-all duration-200 ${isOpen ? 'max-h-60' : 'max-h-0'}`}>
                        <div className='pb-2 space-y-1 pl-4'>
                          {item.children.map((child) => (
                            <Link
                              key={child.href}
                              href={child.href!}
                              onClick={() => setMenuOpen(false)}
                              className='flex min-h-[44px] items-center text-base text-white/75 hover:text-gold transition-colors'
                            >
                              {child.label}
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <Link
                    key={item.href}
                    href={item.href!}
                    onClick={() => setMenuOpen(false)}
                    className='flex min-h-[52px] items-center border-b border-white/10 text-base font-medium text-white hover:text-gold transition-colors'
                  >
                    {item.label}
                  </Link>
                );
              })}

              <div className='mt-4'>
                {topLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className='flex min-h-[44px] items-center text-base text-white/75 hover:text-gold transition-colors'
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </nav>

            {/* Social in Drawer */}
            <div className='px-6 py-4 border-t border-white/10'>
              <div className='flex gap-4'>
                {socials.map((social, i) => (
                  <a
                    key={i}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className='w-11 h-11 rounded-full border border-white/10 text-white/60 hover:border-gold hover:text-gold transition-all duration-200 flex items-center justify-center'
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={social.icon}
                      alt={social.label}
                      width={20}
                      height={20}
                      className='w-5 h-5 invert opacity-80 hover:opacity-100 transition-opacity'
                    />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <SearchOverlay isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}