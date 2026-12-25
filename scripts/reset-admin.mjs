/**
 * Set a new password for an admin. Asks for it, so it is never saved in a file
 * or in the terminal history.
 *
 *   node --env-file=.env.local scripts/reset-admin.mjs    local database
 *   node --env-file=.env scripts/reset-admin.mjs          on the cPanel server
 *   node scripts/reset-admin.mjs --hash                   only print a hash to
 *                                                         paste into phpMyAdmin
 */
import { createInterface } from 'node:readline/promises'
import bcrypt from 'bcryptjs'

const MIN_LENGTH = 12
const rl = createInterface({ input: process.stdin, output: process.stdout })

async function askPassword() {
  const password = await rl.question(`New password (at least ${MIN_LENGTH} characters): `)
  if (password.length < MIN_LENGTH) throw new Error('That password is too short.')
  return bcrypt.hash(password, 12)
}

try {
  if (process.argv.includes('--hash')) {
    console.log(`\n${await askPassword()}`)
  } else {
    const { PrismaClient } = await import('@prisma/client')
    const prisma = new PrismaClient()
    const admins = await prisma.user.findMany({ where: { role: 'admin' }, select: { id: true, email: true } })
    console.log(`Admin accounts: ${admins.map((admin) => admin.email).join(', ') || 'none'}`)
    const email = (await rl.question('Email of the admin to change: ')).trim().toLowerCase()
    const admin = admins.find((candidate) => candidate.email === email)
    if (!admin) throw new Error(`No admin with the email "${email}".`)
    await prisma.user.update({ where: { id: admin.id }, data: { password: await askPassword() } })
    await prisma.$disconnect()
    console.log('Password changed.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  rl.close()
}
