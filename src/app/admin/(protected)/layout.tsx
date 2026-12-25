import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth'
import { isStaff } from '@/lib/permissions'
import AdminShell from './AdminShell'

export default async function AdminProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  if (!session || !isStaff(session.role)) {
    redirect('/admin/login')
  }

  return <AdminShell>{children}</AdminShell>
}
