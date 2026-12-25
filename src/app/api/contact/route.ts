import { NextResponse } from 'next/server'
import { z } from 'zod'
import prisma from '@/lib/prisma'
import { ownerMailBreaker } from '@/lib/circuit-breaker'
import { sendContactEmail } from '@/lib/notify'
import { checkRateLimit, clientIp } from '@/lib/rateLimit'

const SUBJECTS = {
  order: 'Order inquiry',
  product: 'Product question',
  general: 'General inquiry',
  feedback: 'Feedback',
} as const

const ContactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  subject: z.enum(['order', 'product', 'general', 'feedback'], 'Please choose a subject.'),
  message: z.string().trim().min(5, 'Please write a message.').max(3000, 'Please keep it under 3,000 characters.'),
})

/** Saves the message as an admin notification and emails the owner. */
export async function POST(request: Request) {
  const ip = clientIp(request)
  if (!checkRateLimit(`contact:${ip}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many messages. Please try again later.' }, { status: 429 })
  }

  const parsed = ContactSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid message' }, { status: 400 })
  }
  const { name, email, message } = parsed.data
  const subject = SUBJECTS[parsed.data.subject]

  try {
    await prisma.notification.create({
      data: {
        type: 'contact',
        title: `${subject} from ${name}`,
        message: `${message}\n\nReply to: ${email}`,
      },
    })
  } catch (error) {
    console.error('Contact message could not be saved:', error)
    return NextResponse.json({ error: 'Your message could not be sent. Please try again.' }, { status: 500 })
  }

  ownerMailBreaker
    .run(() => sendContactEmail({ name, email, subject, message }))
    .catch((error) => console.error('Contact email failed:', error))

  return NextResponse.json({ success: true })
}
