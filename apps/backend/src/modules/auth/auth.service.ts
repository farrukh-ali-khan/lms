import bcrypt from "bcrypt";
import { prisma } from "../../config/prisma";
import { redis } from "../../config/redis";
import { AppError, UnauthorizedError, NotFoundError } from "../../utils/AppError";
import {
  signAccessToken,
  generateRefreshToken,
  hashToken,
  generateShortToken,
  refreshExpiryDate,
} from "./token.utils";
import type { RegisterInput, LoginInput } from "./auth.validators";
import { sendVerificationEmail, sendResetPasswordEmail } from "../../jobs/email.queue";

const SALT_ROUNDS = 12;
const EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1h

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new AppError("Email already registered", 409);

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const emailVerifyToken = generateShortToken();

  const user = await prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      passwordHash,
      role: input.role,
      emailVerifyToken,
      emailVerifyExpiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MS),
    },
  });

  await sendVerificationEmail(user.email, emailVerifyToken);

  return { id: user.id, email: user.email, fullName: user.fullName };
}

export async function verifyEmail(token: string) {
  const user = await prisma.user.findFirst({
    where: { emailVerifyToken: token, emailVerifyExpiresAt: { gt: new Date() } },
  });
  if (!user) throw new AppError("Invalid or expired verification token", 400);

  await prisma.user.update({
    where: { id: user.id },
    data: { isEmailVerified: true, emailVerifyToken: null, emailVerifyExpiresAt: null },
  });
}

export async function loginUser(input: LoginInput, deviceInfo?: string) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) throw new UnauthorizedError("Invalid email or password");

  const validPassword = await bcrypt.compare(input.password, user.passwordHash);
  if (!validPassword) throw new UnauthorizedError("Invalid email or password");

  if (!user.isActive) throw new UnauthorizedError("Account is deactivated");
  if (!user.isEmailVerified) throw new UnauthorizedError("Please verify your email first");

  const accessToken = signAccessToken({ userId: user.id, role: user.role });
  const { raw: refreshTokenRaw, hash } = generateRefreshToken();

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hash,
      deviceInfo: deviceInfo ?? "unknown",
      expiresAt: refreshExpiryDate(),
    },
  });

  return {
    accessToken,
    refreshToken: refreshTokenRaw,
    user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
  };
}

export async function refreshAccessToken(refreshTokenRaw: string) {
  const hash = hashToken(refreshTokenRaw);

  const stored = await prisma.refreshToken.findFirst({
    where: { tokenHash: hash, isRevoked: false, expiresAt: { gt: new Date() } },
    include: { user: true },
  });

  if (!stored) throw new UnauthorizedError("Invalid or expired refresh token");

  const accessToken = signAccessToken({ userId: stored.user.id, role: stored.user.role });
  return { accessToken };
}

// Logout single device — only revokes the session tied to this refresh token
export async function logoutDevice(refreshTokenRaw: string) {
  const hash = hashToken(refreshTokenRaw);
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hash },
    data: { isRevoked: true },
  });
}

// Logout all devices — revokes every session for the user
export async function logoutAllDevices(userId: string) {
  await prisma.refreshToken.updateMany({
    where: { userId, isRevoked: false },
    data: { isRevoked: true },
  });
}

export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  // Don't reveal whether the email exists — always respond as success upstream
  if (!user) return;

  const resetToken = generateShortToken();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetPasswordToken: resetToken,
      resetPasswordExpiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    },
  });

  await sendResetPasswordEmail(user.email, resetToken);
}

export async function resetPassword(token: string, newPassword: string) {
  const user = await prisma.user.findFirst({
    where: { resetPasswordToken: token, resetPasswordExpiresAt: { gt: new Date() } },
  });
  if (!user) throw new AppError("Invalid or expired reset token", 400);

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpiresAt: null,
      },
    }),
    // Security best practice: revoke all active sessions after password reset
    prisma.refreshToken.updateMany({
      where: { userId: user.id, isRevoked: false },
      data: { isRevoked: true },
    }),
  ]);
}

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      avatarUrl: true,
      isEmailVerified: true,
      createdAt: true,
    },
  });
  if (!user) throw new NotFoundError("User");
  return user;
}

export async function updateProfile(userId: string, input: { fullName?: string; avatarUrl?: string }) {
  return prisma.user.update({
    where: { id: userId },
    data: input,
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      avatarUrl: true,
      isEmailVerified: true,
      createdAt: true,
    },
  });
}
