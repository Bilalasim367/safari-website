'use client'
import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { can, canOpenAdminPage } from '@/lib/permissions'
import AdminSidebar from '@/components/admin/AdminSidebar'
import AdminTopbar from '@/components/admin/AdminTopbar'

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const pathname = usePathname()
  const { user } = useAuth()
  const allowed = !user || canOpenAdminPage(user.role, pathname)
  const readOnly = Boolean(user) && !can(user?.role, 'catalog:write')

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-muted/20">
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <AdminTopbar onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto p-6 md:p-8 lg:p-10">
          {readOnly && (
            <p role="status" className="mb-6 rounded-lg border border-border bg-white px-4 py-3 text-sm text-muted-foreground">
              Your account is view only. Changes you make here will not be saved.
            </p>
          )}
          {allowed ? (
            children
          ) : (
            <div className="rounded-xl border bg-white py-16 text-center">
              <h2 className="font-heading text-xl font-semibold">You don&apos;t have access to this page</h2>
              <p className="mt-2 text-sm text-muted-foreground">Ask a store admin if you need it.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}