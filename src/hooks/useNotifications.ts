import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'

export interface AdminNotification {
  id: string
  type: string
  title: string
  message: string
  read: boolean
  createdAt: string
}

const REFRESH_MS = 60_000

/** The latest store notifications, checked again every minute. */
export function useNotifications() {
  const [notifications, setNotifications] = useState<AdminNotification[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/notifications', { cache: 'no-store' })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as AdminNotification[]
        if (cancelled) return
        setNotifications(data)
        setFailed(false)
      } catch {
        if (!cancelled) setFailed(true)
      }
    }
    void load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  const markAllRead = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setNotifications((list) => list?.map((n) => ({ ...n, read: true })) ?? null)
    } catch {
      toast.error('Could not mark notifications as read')
    }
  }, [])

  return {
    notifications,
    failed,
    unread: notifications?.filter((n) => !n.read).length ?? 0,
    markAllRead,
  }
}

export function timeAgo(date: string): string {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`
  const days = Math.floor(minutes / (60 * 24))
  return days < 7 ? `${days} d ago` : new Date(date).toLocaleDateString()
}
