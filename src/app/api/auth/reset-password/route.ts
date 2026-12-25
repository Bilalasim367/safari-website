import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { validatePassword } from '@/lib/validation';
import { invalidateUserSession } from '@/lib/auth';
import { checkRateLimit, clientIp } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, resetCode, newPassword } = body;

    if (typeof email !== 'string' || typeof resetCode !== 'string' || !email || !resetCode || !newPassword) {
      return NextResponse.json(
        { success: false, message: 'All fields are required' },
        { status: 400 }
      );
    }

    // The code is short, so cap guesses per account as well as per address.
    const account = email.toLowerCase();
    if (
      !checkRateLimit(`reset:ip:${clientIp(request)}`, 20) ||
      !checkRateLimit(`reset:email:${account}`, 10)
    ) {
      return NextResponse.json(
        { success: false, message: 'Too many attempts. Please try again later.' },
        { status: 429 }
      );
    }

    const validationError = validatePassword(newPassword);
    if (validationError) {
      return NextResponse.json(
        { success: false, message: validationError },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({ 
      where: { 
        email: account,
        resetCode: resetCode.toUpperCase(),
      },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Invalid reset code' },
        { status: 400 }
      );
    }

    if (!user.resetCodeExpiry || new Date() > user.resetCodeExpiry) {
      return NextResponse.json(
        { success: false, message: 'Reset code has expired' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        resetCode: null,
        resetCodeExpiry: null,
      },
    });
    // Sessions opened with the old password end here.
    invalidateUserSession(user.id);

    return NextResponse.json({
      success: true,
      message: 'Password reset successfully',
    });
  } catch (error) {
    console.error('Password reset error:', error);
    return NextResponse.json(
      { success: false, message: 'An error occurred' },
      { status: 500 }
    );
  }
}