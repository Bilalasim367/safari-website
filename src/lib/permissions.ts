/**
 * Role-based access control.
 *
 *   admin   everything
 *   editor  products, bundles, categories, homepage content; can view orders
 *   viewer  read-only: products, content, orders
 *
 * Roles live in `User.role`. This file has no server imports so the dashboard
 * can hide what a role cannot use, but the API checks are what enforce it.
 */
export type Permission =
  | 'catalog:read'
  | 'catalog:write'
  | 'content:read'
  | 'content:write'
  | 'orders:read'
  | 'orders:write'
  | 'users:manage'
  | 'settings:manage'

const READ: Permission[] = ['catalog:read', 'content:read', 'orders:read']

const ROLE_PERMISSIONS: Record<string, ReadonlySet<Permission>> = {
  admin: new Set<Permission>([
    ...READ,
    'catalog:write',
    'content:write',
    'orders:write',
    'users:manage',
    'settings:manage',
  ]),
  editor: new Set<Permission>([...READ, 'catalog:write', 'content:write']),
  viewer: new Set<Permission>(READ),
}

export const STAFF_ROLES = ['admin', 'editor', 'viewer'] as const
export const ASSIGNABLE_ROLES = ['customer', 'viewer', 'editor', 'admin'] as const

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!role || !Object.hasOwn(ROLE_PERMISSIONS, role)) return false
  return ROLE_PERMISSIONS[role].has(permission)
}

export function isStaff(role: string | null | undefined): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role ?? '')
}

/** Longest prefix first, so the specific page wins over its parent. */
const PAGE_PERMISSIONS: [prefix: string, permission: Permission][] = [
  ['/admin/products/bulk-upload', 'catalog:write'],
  ['/admin/products/bulk-import', 'catalog:write'],
  ['/admin/products/bulk-price', 'catalog:write'],
  ['/admin/products/import', 'catalog:write'],
  ['/admin/products', 'catalog:read'],
  ['/admin/bundles', 'catalog:read'],
  ['/admin/categories', 'catalog:read'],
  ['/admin/orders', 'orders:read'],
  ['/admin/returns', 'orders:read'],
  ['/admin/dashboard', 'orders:read'],
  ['/admin/showcase', 'content:read'],
  ['/admin/homepage', 'content:read'],
  ['/admin/popup-settings', 'content:read'],
  ['/admin/notifications', 'orders:read'],
]

/** Pages not listed (customers, settings, marketing, signup) are admin only. */
export function canOpenAdminPage(role: string | null | undefined, pathname: string): boolean {
  const match = PAGE_PERMISSIONS.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
  return can(role, match ? match[1] : 'settings:manage')
}
