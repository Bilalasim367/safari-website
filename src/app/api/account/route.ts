import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { validatePhone } from '@/lib/validation'

/** The signed-in customer's own name and phone. */
export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Please log in' }, { status: 401 })
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { name: true, phone: true },
  })
  return NextResponse.json(user, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PUT(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Please log in' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const name = `${text(body?.firstName)} ${text(body?.lastName)}`.trim()
  const phone = text(body?.phone)
  if (!name || name.length > 100) {
    return NextResponse.json({ error: 'Please enter your name' }, { status: 400 })
  }
  const phoneError = validatePhone(phone)
  if (phoneError) return NextResponse.json({ error: phoneError }, { status: 400 })

  try {
    await prisma.user.update({ where: { id: session.userId }, data: { name, phone: phone || null } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating account:', error)
    return NextResponse.json({ error: 'Could not save your details' }, { status: 500 })
  }
}
