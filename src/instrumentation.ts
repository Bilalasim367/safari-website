import type { Instrumentation } from 'next'
import { logEvent } from '@/lib/logger'

/** Every uncaught server error, with the route it came from. */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const { message, digest } = error as Error & { digest?: string }
  logEvent('error', 'request.failed', {
    method: request.method,
    // Query strings can carry personal data.
    path: request.path.split('?')[0],
    route: context.routePath,
    message,
    digest,
  })
}
