import { logEvent } from '@/lib/logger'

const FAILURE_LIMIT = 5
const COOLDOWN_MS = 60_000

/**
 * Stops calling an outside service that keeps failing. After five failures in a
 * row, calls are refused for a minute; then the next call is let through and
 * its result decides whether to resume.
 */
class CircuitBreaker {
  private failures = 0
  private openUntil = 0

  constructor(
    private readonly name: string,
    /** Return false for errors that say nothing about the service's health. */
    private readonly isOutage: (error: unknown) => boolean = () => true,
  ) {}

  async run<T>(call: () => Promise<T>): Promise<T> {
    if (Date.now() < this.openUntil) {
      throw new Error(`${this.name} is paused after repeated failures`)
    }
    try {
      const result = await call()
      this.failures = 0
      return result
    } catch (error) {
      if (!this.isOutage(error)) throw error
      this.failures += 1
      if (this.failures >= FAILURE_LIMIT) {
        this.openUntil = Date.now() + COOLDOWN_MS
        logEvent('warn', 'circuit.opened', { service: this.name, seconds: COOLDOWN_MS / 1000 })
      }
      throw error
    }
  }
}

// A rejected recipient address is that one customer's typo, not an outage.
const MAIL_OUTAGE_CODES = new Set(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'EAUTH'])
const isMailOutage = (error: unknown) =>
  MAIL_OUTAGE_CODES.has(String((error as { code?: unknown } | null)?.code))

export const smtpBreaker = new CircuitBreaker('Email', isMailOutage)
export const ownerMailBreaker = new CircuitBreaker('Owner email', isMailOutage)
export const metaBreaker = new CircuitBreaker('Meta Conversions API')
