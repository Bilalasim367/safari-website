import React from 'react'
import Link from 'next/link'
import type { Metadata } from 'next'
import ShopContent from '@/app/shop/ShopContent'
import { Breadcrumb, BreadcrumbList, BreadcrumbItem, BreadcrumbLink, BreadcrumbSeparator, BreadcrumbPage } from '@/components/ui/breadcrumb'
import { SITE_URL } from '@/lib/site'
import { getSiteContent } from '@/lib/homepage-content-store'

export const metadata: Metadata = {
  title: "Our Collection",
  description: "Explore our complete collection of designer-inspired perfumes and attars for men, women, and unisex at affordable PKR prices.",
  alternates: { canonical: `${SITE_URL}/collections` },
}

export default async function CollectionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { collectionsPage } = await getSiteContent();

  return (
    <div>
      <div className="bg-background border-b border-border py-6 md:py-20">
        <div className="container-custom">
          <div className="max-w-2xl">
            <p className="text-muted-foreground hidden md:block text-sm tracking-[0.3em] uppercase mb-4">{collectionsPage.eyebrow}</p>
            <h1 className="text-3xl md:text-6xl lg:text-7xl font-serif text-foreground mb-2 md:mb-6">{collectionsPage.title}</h1>
            <p className="text-muted-foreground text-base md:text-lg max-w-md">
              {collectionsPage.description}
            </p>
          </div>
          <div className="mt-3 md:mt-8">
            <Breadcrumb>
              <BreadcrumbList className="text-sm">
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors">Home</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage className="text-foreground">Our Collection</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </div>
      </div>
      <ShopContent searchParams={params} />
    </div>
  )
}