import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import crypto from "crypto";
import { prisma } from "../../config/prisma";
import { AppError, NotFoundError } from "../../utils/AppError";
import { minioClient, MINIO_BUCKET, buildObjectKey, STORAGE_FOLDERS } from "../../config/minio";

function generateCertificateNumber(): string {
  const year = new Date().getFullYear();
  const random = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `LMS-${year}-${random}`;
}

async function generateCertificatePdf(studentName: string, courseTitle: string, certNumber: string) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([842, 595]); // A4 landscape
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const { width, height } = page.getSize();

  page.drawRectangle({
    x: 20,
    y: 20,
    width: width - 40,
    height: height - 40,
    borderColor: rgb(0.1, 0.1, 0.4),
    borderWidth: 3,
  });

  page.drawText("Certificate of Completion", {
    x: width / 2 - 200,
    y: height - 140,
    size: 28,
    font,
    color: rgb(0.1, 0.1, 0.4),
  });

  page.drawText("This certifies that", {
    x: width / 2 - 70,
    y: height - 200,
    size: 14,
    font: regularFont,
  });

  page.drawText(studentName, {
    x: width / 2 - studentName.length * 6,
    y: height - 240,
    size: 24,
    font,
  });

  page.drawText(`has successfully completed the course`, {
    x: width / 2 - 130,
    y: height - 280,
    size: 14,
    font: regularFont,
  });

  page.drawText(courseTitle, {
    x: width / 2 - courseTitle.length * 5,
    y: height - 315,
    size: 18,
    font,
  });

  page.drawText(`Certificate No: ${certNumber}`, {
    x: 60,
    y: 60,
    size: 10,
    font: regularFont,
  });

  page.drawText(`Issued: ${new Date().toLocaleDateString()}`, {
    x: width - 220,
    y: 60,
    size: 10,
    font: regularFont,
  });

  return pdfDoc.save();
}

export async function issueCertificate(studentId: string, courseId: string) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    include: { student: true, course: true },
  });
  if (!enrollment) throw new NotFoundError("Enrollment");
  if (enrollment.status !== "COMPLETED") {
    throw new AppError("Course must be 100% completed before issuing a certificate", 400);
  }

  const existing = await prisma.certificate.findFirst({ where: { studentId, courseId } });
  if (existing) return existing;

  const certificateNumber = generateCertificateNumber();
  const pdfBytes = await generateCertificatePdf(
    enrollment.student.fullName,
    enrollment.course.title,
    certificateNumber,
  );

  const objectKey = buildObjectKey(STORAGE_FOLDERS.certificates, `${certificateNumber}.pdf`);
  await minioClient.putObject(MINIO_BUCKET, objectKey, Buffer.from(pdfBytes), pdfBytes.length, {
    "Content-Type": "application/pdf",
  });

  return prisma.certificate.create({
    data: { studentId, courseId, certificateNumber, pdfUrl: objectKey },
  });
}

export async function listMyCertificates(studentId: string) {
  return prisma.certificate.findMany({
    where: { studentId },
    include: { student: { select: { fullName: true } } },
    orderBy: { issuedAt: "desc" },
  });
}

export async function getCertificateDownloadUrl(certificateId: string, studentId: string) {
  const certificate = await prisma.certificate.findUnique({ where: { id: certificateId } });
  if (!certificate) throw new NotFoundError("Certificate");
  if (certificate.studentId !== studentId) throw new AppError("Not your certificate", 403);

  return minioClient.presignedGetObject(MINIO_BUCKET, certificate.pdfUrl, 60 * 60);
}

export async function verifyCertificate(certificateNumber: string) {
  const certificate = await prisma.certificate.findUnique({
    where: { certificateNumber },
    include: {
      student: { select: { fullName: true } },
    },
  });
  if (!certificate) throw new NotFoundError("Certificate");

  const course = await prisma.course.findUnique({
    where: { id: certificate.courseId },
    select: { title: true },
  });

  return {
    valid: true,
    studentName: certificate.student.fullName,
    courseTitle: course?.title,
    issuedAt: certificate.issuedAt,
  };
}
