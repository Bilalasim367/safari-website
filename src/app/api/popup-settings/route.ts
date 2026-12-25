import { NextResponse } from 'next/server'
import { requirePermission } from '@/lib/admin-guard'
import { revalidateSiteChrome } from '@/lib/revalidate-storefront'
import { readPopupSettings, writePopupSettings, type PopupSettings } from '@/lib/popup-settings'

export async function GET() {
  const settings = await readPopupSettings()
  return NextResponse.json(settings)
}

export async function PUT(request: Request) {
  try {
    const auth = await requirePermission('content:write')
    if (!auth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()

    const next: PopupSettings = {
      enabled: body.enabled !== false,
      whatsappNumber:
        typeof body.whatsappNumber === 'string' && body.whatsappNumber.trim()
          ? body.whatsappNumber.trim().replace(/\D/g, '')
          : '923107435020',
      names:
        Array.isArray(body.names) && body.names.length
          ? body.names.map((n: string) => n.trim()).filter(Boolean)
          : [],
      cities:
        Array.isArray(body.cities) && body.cities.length
          ? body.cities.map((c: string) => c.trim()).filter(Boolean)
          : [],
    }

    await writePopupSettings(next)
    // Product pages carry the WhatsApp number.
    revalidateSiteChrome()
    return NextResponse.json(next)
  } catch {
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 })
  }
}