import fs from 'fs'
import path from 'path'
import prisma from '@/lib/prisma'

/**
 * Dashboard settings stored as one JSON row in `SiteContent`.
 *
 * They used to live only in `data/*.json`, where a deploy could overwrite them.
 * That file is still read until the first save, so existing settings carry over.
 */
export async function readSiteJson(key: string, legacyFile: string): Promise<unknown> {
  try {
    const row = await prisma.siteContent.findUnique({ where: { key } })
    if (row) return JSON.parse(row.value)
  } catch (error) {
    console.error(`Could not read "${key}" from the database:`, error)
  }
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', legacyFile), 'utf-8'))
  } catch {
    return null
  }
}

export async function writeSiteJson(key: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value)
  await prisma.siteContent.upsert({
    where: { key },
    create: { key, value: json },
    update: { value: json },
  })
}
