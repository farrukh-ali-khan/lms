import { Queue, Worker } from "bullmq";
import nodemailer from "nodemailer";
import { bullConnection } from "../config/redis";
import { env } from "../config/env";
import { logger } from "../config/logger";

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: false, // Mailhog doesn't use TLS
});

interface EmailJobData {
  to: string;
  subject: string;
  html: string;
}

export const emailQueue = new Queue<EmailJobData>("email", bullConnection);

export const emailWorker = new Worker<EmailJobData>(
  "email",
  async (job) => {
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: job.data.to,
      subject: job.data.subject,
      html: job.data.html,
    });
  },
  bullConnection,
);

emailWorker.on("completed", (job) => logger.info(`Email sent: ${job.id} -> ${job.data.to}`));
emailWorker.on("failed", (job, err) =>
  logger.error(`Email failed: ${job?.id} -> ${job?.data.to} - ${err.message}`),
);

export async function sendVerificationEmail(to: string, token: string) {
  const link = `${env.CLIENT_URL}/verify-email?token=${token}`;
  await emailQueue.add("verify-email", {
    to,
    subject: "Verify your LMS account",
    html: `<p>Click to verify your email: <a href="${link}">${link}</a></p><p>Expires in 24 hours.</p>`,
  });
}

export async function sendResetPasswordEmail(to: string, token: string) {
  const link = `${env.CLIENT_URL}/reset-password?token=${token}`;
  await emailQueue.add("reset-password", {
    to,
    subject: "Reset your LMS password",
    html: `<p>Click to reset your password: <a href="${link}">${link}</a></p><p>Expires in 1 hour.</p>`,
  });
}
