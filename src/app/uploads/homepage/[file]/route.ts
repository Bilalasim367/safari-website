import { readFile } from 'fs/promises'
import path from 'path'

export const runtime = 'nodejs'

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
}

/**
 * Next only serves `public/` files that existed when it was built, so images
 * uploaded from the dashboard afterwards are read from disk here.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  // Only names the upload route generates: a UUID and a known extension.
  const match = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.exec(file)
  if (!match) return new Response('Not found', { status: 404 })

  try {
    const body = await readFile(path.join(process.cwd(), 'public', 'uploads', 'homepage', file))
    return new Response(new Uint8Array(body), {
      headers: {
        'Content-Type': TYPES[match[1]],
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
