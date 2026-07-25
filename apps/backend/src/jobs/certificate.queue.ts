import { Queue, Worker } from "bullmq";
import { bullConnection } from "../config/redis";
import { logger } from "../config/logger";
import { issueCertificate } from "../modules/certificates/certificate.service";

interface CertificateJobData {
  studentId: string;
  courseId: string;
}

export const certificateQueue = new Queue<CertificateJobData>("certificate", bullConnection);

export const certificateWorker = new Worker<CertificateJobData>(
  "certificate",
  async (job) => {
    await issueCertificate(job.data.studentId, job.data.courseId);
  },
  bullConnection,
);

certificateWorker.on("completed", (job) =>
  logger.info(`Certificate issued for student ${job.data.studentId}, course ${job.data.courseId}`),
);
certificateWorker.on("failed", (job, err) =>
  logger.error(`Certificate issuance failed: ${job?.id} - ${err.message}`),
);

export async function queueCertificateIssuance(studentId: string, courseId: string) {
  await certificateQueue.add("issue", { studentId, courseId });
}
