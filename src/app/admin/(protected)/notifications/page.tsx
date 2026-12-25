'use client'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { timeAgo, useNotifications } from '@/hooks/useNotifications'

export default function NotificationsPage() {
  const { notifications, unread, failed, markAllRead } = useNotifications()

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Notifications</h1>
          <p className="mt-1 text-muted-foreground">{unread} unread</p>
        </div>
        {unread > 0 && (
          <Button variant="outline" onClick={markAllRead}>
            Mark all as read
          </Button>
        )}
      </div>

      {failed ? (
        <Card className="p-10 text-center text-muted-foreground">
          Could not load notifications. Refresh the page to try again.
        </Card>
      ) : !notifications ? (
        <Skeleton className="h-72" />
      ) : notifications.length === 0 ? (
        <Card className="p-10 text-center text-muted-foreground">
          Nothing yet. New orders and customer messages will appear here.
        </Card>
      ) : (
        <Card className="divide-y p-0">
          {notifications.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-4 p-4 ${n.read ? '' : 'bg-gold/10'}`}>
              <div className="min-w-0">
                <p className={`text-sm ${n.read ? '' : 'font-semibold'}`}>{n.title}</p>
                <p className="mt-0.5 whitespace-pre-line break-words text-sm text-muted-foreground">{n.message}</p>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
