'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import CartSidebar from '@/components/CartSidebar'
import FloatingWhatsApp from '@/components/FloatingWhatsApp'
import SocialProofPopup from '@/components/SocialProofPopup'
import type { StoreNavLink } from '@/lib/store-nav'
import type { SiteContentBundle } from '@/lib/homepage-content-store'

interface SiteShellProps {
  children: React.ReactNode
  siteContent: SiteContentBundle
  navLinks: StoreNavLink[]
}

export default function SiteShell({ children, siteContent, navLinks }: SiteShellProps) {
  const pathname = usePathname() || ''
  const isAdmin = pathname.startsWith('/admin')
  const mainRef = useRef<HTMLElement>(null)
  const previousPath = useRef(pathname)

  // Fade in after a navigation. The first page load is left alone so it paints
  // as early as possible.
  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = mainRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 220,
      easing: 'ease-out',
    })
    return () => animation?.cancel()
  }, [pathname])

  useEffect(() => {
    if (isAdmin) {
      document.body.classList.add('h-screen', 'overflow-hidden')
      document.body.classList.remove('min-h-full', 'flex', 'flex-col')
    } else {
      document.body.classList.remove('h-screen', 'overflow-hidden')
      document.body.classList.add('min-h-full', 'flex', 'flex-col')
    }
  }, [isAdmin])

  return (
    <>
      {!isAdmin && <Header content={siteContent.header} navLinks={navLinks} />}
      {isAdmin ? (
        children
      ) : (
        <main ref={mainRef} className="flex-1 md:pt-28">{children}</main>
      )}
      {!isAdmin && <Footer content={siteContent.footer} />}
      {!isAdmin && <CartSidebar />}
      {!isAdmin && <FloatingWhatsApp />}
      {!isAdmin && <SocialProofPopup />}
    </>
  )
}