/**
 * Compressed MySQL backup of DATABASE_URL into ./backups (newest 14 kept).
 *
 *   npm run db:backup                                    local (.env.local)
 *   node --env-file=.env scripts/backup-db.mjs           on cPanel, from cron
 *
 * Restore:  gunzip -c backups/FILE.sql.gz | mysql -u USER -p DB_NAME
 *
 * Set MYSQLDUMP_PATH if mysqldump is not on the PATH.
 */
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

const KEEP = 14
const DIR = path.join(import.meta.dirname, '..', 'backups')
const WINDOWS_DUMP = 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe'

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set.')
  process.exit(1)
}

const url = new URL(process.env.DATABASE_URL)
const database = decodeURIComponent(url.pathname.slice(1))
const mysqldump =
  process.env.MYSQLDUMP_PATH || (existsSync(WINDOWS_DUMP) ? WINDOWS_DUMP : 'mysqldump')

mkdirSync(DIR, { recursive: true, mode: 0o700 })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const target = path.join(DIR, `${database}-${stamp}.sql.gz`)
const partial = `${target}.partial`

try {
  const dump = spawn(
    mysqldump,
    [
      `--host=${url.hostname}`,
      `--port=${url.port || 3306}`,
      `--user=${decodeURIComponent(url.username)}`,
      '--single-transaction',
      '--no-tablespaces',
      '--default-character-set=utf8mb4',
      database,
    ],
    // Through the environment so the password never shows in the process list.
    { env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) }, stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const exited = new Promise((resolve, reject) => {
    dump.on('error', reject)
    dump.on('close', resolve)
  })

  // mysqldump ends a complete file with this line.
  let tail = ''
  dump.stdout.on('data', (chunk) => {
    tail = (tail + chunk.toString('latin1')).slice(-200)
  })

  const [code] = await Promise.all([
    exited,
    pipeline(dump.stdout, createGzip(), createWriteStream(partial, { mode: 0o600 })),
  ])
  if (code !== 0) throw new Error(`mysqldump exited with code ${code}`)
  if (!tail.includes('Dump completed')) throw new Error('the dump is incomplete')
  renameSync(partial, target)
} catch (error) {
  rmSync(partial, { force: true })
  console.error(`Backup failed: ${error.message}`)
  process.exit(1)
}

// Old backups go only after a new one is safely written.
const old = readdirSync(DIR)
  .filter((name) => name.startsWith(`${database}-`) && name.endsWith('.sql.gz'))
  .sort()
  .slice(0, -KEEP)
for (const name of old) rmSync(path.join(DIR, name))

console.log(`Saved ${path.relative(process.cwd(), target)} (${Math.round(statSync(target).size / 1024)} KB)`)
