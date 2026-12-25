import nodemailer from 'nodemailer'
import prisma from '@/lib/prisma'
import { smtpBreaker } from '@/lib/circuit-breaker'

interface ConfirmationItem {
  name: string
  price: number
  quantity: number
  size: string
}

interface ConfirmationAddress {
  firstName: string
  lastName: string
  address1: string
  city: string
  state: string
  zipCode: string
}

export async function getTransporter() {
  const settings = await prisma.settings.findFirst()

  if (!settings?.smtpHost || !settings?.smtpPort) {
    return null
  }

  const transport = nodemailer.createTransport({
    // Without limits a dead mail server can hold a request for minutes.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpPort === 465,
    auth: settings.smtpUser && settings.smtpPassword
      ? { user: settings.smtpUser, pass: settings.smtpPassword }
      : undefined,
  })

  return {
    sendMail: (message: Parameters<typeof transport.sendMail>[0]) =>
      smtpBreaker.run(() => transport.sendMail(message)),
  }
}

export async function sendOrderShippedEmail(
  customerEmail: string,
  customerName: string,
  orderNumber: string,
  trackingNumber: string,
  trackUrl: string
) {
  try {
    const transporter = await getTransporter()
    if (!transporter) {
      console.warn('SMTP not configured — email not sent for order', orderNumber)
      return { sent: false, reason: 'SMTP not configured' }
    }

    const settings = await prisma.settings.findFirst()
    const storeName = settings?.storeName || 'Safari Perfumes'
    const storeEmail = settings?.storeEmail || 'noreply@safari-perfumes.com'

    await transporter.sendMail({
      from: `"${storeName}" <${storeEmail}>`,
      to: customerEmail,
      subject: `Your ${storeName} Order #${orderNumber} Has Shipped!`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: #0D0D0D; padding: 24px; text-align: center;">
            <h1 style="color: #B6965D; margin: 0; font-size: 24px;">${storeName}</h1>
          </div>
          <div style="padding: 32px 24px; background: #fff;">
            <h2 style="color: #0D0D0D; margin-top: 0;">Your Order Has Shipped!</h2>
            <p style="color: #555; line-height: 1.6;">Hi ${customerName},</p>
            <p style="color: #555; line-height: 1.6;">
              Great news! Your order <strong>#${orderNumber}</strong> has been shipped and is on its way.
            </p>
            <div style="background: #f5f5f5; border-radius: 8px; padding: 16px; margin: 24px 0;">
              <p style="margin: 0 0 8px; color: #555; font-size: 14px;">Tracking Number</p>
              <p style="margin: 0; font-size: 18px; font-weight: bold; color: #0D0D0D; letter-spacing: 1px;">
                ${trackingNumber}
              </p>
            </div>
            <a href="${trackUrl}"
               style="display: inline-block; background: #B6965D; color: #0D0D0D; text-decoration: none;
                      padding: 14px 32px; border-radius: 6px; font-weight: bold; margin: 16px 0;">
              Track Your Order
            </a>
            <p style="color: #999; font-size: 14px; margin-top: 24px;">
              If you have any questions, reply to this email or contact our support team.
            </p>
          </div>
          <div style="background: #0D0D0D; padding: 16px; text-align: center;">
            <p style="color: #666; font-size: 12px; margin: 0;">
              ${storeName} &mdash; Luxury Fragrances
            </p>
          </div>
        </div>
      `,
    })

    console.log('Shipment email sent to', customerEmail, 'for order', orderNumber)
    return { sent: true }
  } catch (e) {
    console.error('Failed to send shipment email:', e)
    return { sent: false, reason: 'Failed to send shipment email' }
  }
}

export async function sendPasswordResetEmail(
  customerEmail: string,
  customerName: string,
  resetCode: string
) {
  try {
    const settings = await prisma.settings.findFirst()
    const transporter = await getTransporter()
    if (!transporter) {
      console.warn('SMTP not configured — password reset email not sent to', customerEmail)
      return { sent: false, reason: 'SMTP not configured' }
    }

    const storeName = settings?.storeName || 'Safari Perfumes'
    const storeEmail = settings?.storeEmail || 'noreply@safari-perfumes.com'

    await transporter.sendMail({
      from: `"${storeName}" <${storeEmail}>`,
      to: customerEmail,
      subject: `Password Reset Code — ${storeName}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: #0D0D0D; padding: 24px; text-align: center;">
            <h1 style="color: #B6965D; margin: 0; font-size: 24px;">${storeName}</h1>
          </div>
          <div style="padding: 32px 24px; background: #fff;">
            <h2 style="color: #0D0D0D; margin-top: 0;">Password Reset Request</h2>
            <p style="color: #555; line-height: 1.6;">Hi ${customerName},</p>
            <p style="color: #555; line-height: 1.6;">
              We received a request to reset your password. Use the code below to set a new one.
              This code expires in 15 minutes.
            </p>
            <div style="background: #f5f5f5; border-radius: 8px; padding: 24px; margin: 24px 0; text-align: center;">
              <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #0D0D0D;">${resetCode}</span>
            </div>
            <p style="color: #999; font-size: 14px; margin-top: 24px;">
              If you did not request this, you can safely ignore this email.
            </p>
          </div>
          <div style="background: #0D0D0D; padding: 16px; text-align: center;">
            <p style="color: #666; font-size: 12px; margin: 0;">
              ${storeName} &mdash; Luxury Fragrances
            </p>
          </div>
        </div>
      `,
    })

    console.log('Password reset email sent to', customerEmail)
    return { sent: true }
  } catch (e) {
    console.error('Failed to send password reset email:', e)
    return { sent: false, reason: 'Failed to send password reset email' }
  }
}

export async function sendReturnRequestEmail(
  customerEmail: string,
  customerName: string,
  requestId: string,
  type: 'return' | 'exchange' | string,
  productName: string,
  orderNumber?: string | null
) {
  try {
    const settings = await prisma.settings.findFirst()
    if (!settings?.emailNotifications) {
      console.log('Email notifications disabled — return request email not sent to', customerEmail)
      return { sent: false, reason: 'Email notifications disabled' }
    }

    const transporter = await getTransporter()
    if (!transporter) {
      console.warn('SMTP not configured — return request email not sent to', customerEmail)
      return { sent: false, reason: 'SMTP not configured' }
    }

    const storeName = settings?.storeName || 'Safari Perfumes'
    const storeEmail = settings?.storeEmail || 'noreply@safari-perfumes.com'
    const storePhone = settings?.storePhone || '+92 3107435020'
    const typeLabel = type === 'exchange' ? 'Exchange' : 'Return'

    await transporter.sendMail({
      from: `"${storeName}" <${storeEmail}>`,
      to: customerEmail,
      subject: `${typeLabel} Request Received — ${storeName} (${requestId})`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: #0D0D0D; padding: 24px; text-align: center;">
            <h1 style="color: #B6965D; margin: 0; font-size: 24px;">${storeName}</h1>
          </div>
          <div style="padding: 32px 24px; background: #fff;">
            <h2 style="color: #0D0D0D; margin-top: 0;">Your ${typeLabel} Request Is In</h2>
            <p style="color: #555; line-height: 1.6;">Hi ${customerName},</p>
            <p style="color: #555; line-height: 1.6;">
              We have received your ${typeLabel.toLowerCase()} request
              ${orderNumber ? `for order <strong>#${orderNumber}</strong>` : ''} for
              <strong>${productName}</strong>. Our team will review it within 24&ndash;48 hours and
              get back to you on this email address.
            </p>
            <div style="background: #f5f5f5; border-radius: 8px; padding: 16px; margin: 24px 0;">
              <p style="margin: 0 0 8px; color: #555; font-size: 14px;">Your Request ID</p>
              <p style="margin: 0; font-size: 18px; font-weight: bold; color: #0D0D0D; letter-spacing: 1px;">
                ${requestId}
              </p>
            </div>
            <p style="color: #555; line-height: 1.6; font-size: 14px;">
              <strong>Reminder:</strong> Per our policy, ${typeLabel.toLowerCase()} requests must be
              raised within 3 days of delivery. Items must be unused and in original packaging.
            </p>
            <p style="color: #999; font-size: 14px; margin-top: 24px;">
              For urgent help, call us at <strong>${storePhone}</strong>.
            </p>
          </div>
          <div style="background: #0D0D0D; padding: 16px; text-align: center;">
            <p style="color: #666; font-size: 12px; margin: 0;">
              ${storeName} &mdash; Luxury Fragrances
            </p>
          </div>
        </div>
      `,
    })

    console.log('Return request email sent to', customerEmail, 'for', requestId)
    return { sent: true }
  } catch (e) {
    console.error('Failed to send return request email:', e)
    return { sent: false, reason: 'Failed to send return request email' }
  }
}

export async function sendOrderConfirmationEmail(
  customerEmail: string,
  customerName: string,
  orderNumber: string,
  items: ConfirmationItem[],
  subtotal: number,
  shipping: number,
  tax: number,
  total: number,
  shippingAddress: ConfirmationAddress
) {
  try {
    const settings = await prisma.settings.findFirst()
    if (!settings?.emailNotifications || !settings?.orderEmails) {
      console.log('Email notifications disabled — skipping confirmation for order', orderNumber)
      return { sent: false, reason: 'Email notifications disabled' }
    }

    const transporter = await getTransporter()
    if (!transporter) {
      console.warn('SMTP not configured — confirmation email not sent for order', orderNumber)
      return { sent: false, reason: 'SMTP not configured' }
    }

    const storeName = settings?.storeName || 'Safari Perfumes'
    const storeEmail = settings?.storeEmail || 'noreply@safari-perfumes.com'

    const itemsHtml = items.map(item => `
      <tr>
        <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #333;">${item.name} (${item.size})</td>
        <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #333; text-align: center;">${item.quantity}</td>
        <td style="padding: 8px 0; border-bottom: 1px solid #eee; color: #333; text-align: right;">PKR ${(item.price * item.quantity).toFixed(2)}</td>
      </tr>
    `).join('')

    await transporter.sendMail({
      from: `"${storeName}" <${storeEmail}>`,
      to: customerEmail,
      subject: `Order Confirmation — ${storeName} Order #${orderNumber}`,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: #0D0D0D; padding: 24px; text-align: center;">
            <h1 style="color: #B6965D; margin: 0; font-size: 24px;">${storeName}</h1>
          </div>
          <div style="padding: 32px 24px; background: #fff;">
            <h2 style="color: #0D0D0D; margin-top: 0;">Thank You for Your Order!</h2>
            <p style="color: #555; line-height: 1.6;">Hi ${customerName},</p>
            <p style="color: #555; line-height: 1.6;">
              Your order <strong>#${orderNumber}</strong> has been placed successfully.
              We'll notify you when it ships.
            </p>

            <div style="background: #f5f5f5; border-radius: 8px; padding: 16px; margin: 24px 0;">
              <p style="margin: 0 0 8px; color: #555; font-size: 14px; font-weight: bold;">Order Summary</p>
              <table style="width: 100%; border-collapse: collapse;">
                <thead>
                  <tr>
                    <th style="text-align: left; padding: 8px 0; border-bottom: 2px solid #ddd; color: #333; font-size: 13px;">Item</th>
                    <th style="text-align: center; padding: 8px 0; border-bottom: 2px solid #ddd; color: #333; font-size: 13px;">Qty</th>
                    <th style="text-align: right; padding: 8px 0; border-bottom: 2px solid #ddd; color: #333; font-size: 13px;">Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemsHtml}
                </tbody>
                <tfoot>
                  <tr><td colspan="3" style="padding: 4px 0;"></td></tr>
                  <tr>
                    <td colspan="2" style="padding: 4px 0; color: #555; font-size: 14px;">Subtotal</td>
                    <td style="padding: 4px 0; color: #555; font-size: 14px; text-align: right;">PKR ${subtotal.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td colspan="2" style="padding: 4px 0; color: #555; font-size: 14px;">Shipping</td>
                    <td style="padding: 4px 0; color: #555; font-size: 14px; text-align: right;">${shipping === 0 ? 'Free' : 'PKR ' + shipping.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td colspan="2" style="padding: 4px 0; color: #555; font-size: 14px;">Tax</td>
                    <td style="padding: 4px 0; color: #555; font-size: 14px; text-align: right;">PKR ${tax.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td colspan="2" style="padding: 8px 0; border-top: 2px solid #ddd; font-weight: bold; color: #0D0D0D; font-size: 16px;">Total</td>
                    <td style="padding: 8px 0; border-top: 2px solid #ddd; font-weight: bold; color: #0D0D0D; font-size: 16px; text-align: right;">PKR ${total.toFixed(2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div style="background: #f5f5f5; border-radius: 8px; padding: 16px; margin: 24px 0;">
              <p style="margin: 0 0 8px; color: #555; font-size: 14px; font-weight: bold;">Shipping To</p>
              <p style="margin: 0; color: #333; line-height: 1.6;">
                ${shippingAddress.firstName} ${shippingAddress.lastName}<br>
                ${shippingAddress.address1}<br>
                ${shippingAddress.city}, ${shippingAddress.state} ${shippingAddress.zipCode}
              </p>
            </div>

            <p style="color: #999; font-size: 14px; margin-top: 24px;">
              If you have any questions, reply to this email or contact our support team.
            </p>
          </div>
          <div style="background: #0D0D0D; padding: 16px; text-align: center;">
            <p style="color: #666; font-size: 12px; margin: 0;">
              ${storeName} &mdash; Luxury Fragrances
            </p>
          </div>
        </div>
      `,
    })

    console.log('Confirmation email sent to', customerEmail, 'for order', orderNumber)
    return { sent: true }
  } catch (e) {
    console.error('Failed to send confirmation email:', e)
    return { sent: false, reason: 'Failed to send confirmation email' }
  }
}
