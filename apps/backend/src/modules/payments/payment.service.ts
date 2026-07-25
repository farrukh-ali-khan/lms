import crypto from "crypto";
import { prisma } from "../../config/prisma";
import { AppError, NotFoundError } from "../../utils/AppError";
import { paymentProvider } from "./stripe.provider";
import { validateCoupon } from "./coupon.service";

export async function initiateCheckout(courseId: string, studentId: string, couponCode?: string) {
  const [course, student] = await Promise.all([
    prisma.course.findUnique({ where: { id: courseId } }),
    prisma.user.findUnique({ where: { id: studentId } }),
  ]);
  if (!course) throw new NotFoundError("Course");
  if (!student) throw new NotFoundError("Student");
  if (!course.isPublished) throw new AppError("Course is not published", 400);

  const alreadyEnrolled = await prisma.enrollment.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });
  if (alreadyEnrolled) throw new AppError("Already enrolled in this course", 409);

  let amount = Number(course.price);
  if (couponCode) {
    const discountPercent = await validateCoupon(couponCode, courseId);
    amount = Math.round(amount * (1 - discountPercent / 100) * 100) / 100;
  }

  if (amount <= 0) {
    await prisma.enrollment.create({ data: { studentId, courseId } });
    await prisma.payment.create({
      data: {
        studentId,
        courseId,
        amount: 0,
        provider: "coupon-full-discount",
        transactionId: crypto.randomUUID(),
        status: "SUCCEEDED",
        paidAt: new Date(),
      },
    });
    return { free: true as const };
  }

  const result = await paymentProvider.initiate({
    amount,
    currency: "usd",
    courseId,
    studentId,
    studentEmail: student.email,
  });

  await prisma.payment.create({
    data: {
      studentId,
      courseId,
      amount,
      provider: "stripe",
      transactionId: result.providerReference,
      status: "PENDING",
    },
  });

  return { free: false as const, checkoutUrl: result.checkoutUrl };
}

export async function verifyAndCompletePayment(providerReference: string) {
  const payment = await prisma.payment.findUnique({ where: { transactionId: providerReference } });
  if (!payment) throw new NotFoundError("Payment");
  if (payment.status === "SUCCEEDED") return payment;

  const result = await paymentProvider.verify(providerReference);

  if (result.status === "SUCCEEDED") {
    await prisma.$transaction([
      prisma.payment.update({
        where: { id: payment.id },
        data: { status: "SUCCEEDED", paidAt: new Date() },
      }),
      prisma.enrollment.upsert({
        where: { studentId_courseId: { studentId: payment.studentId, courseId: payment.courseId } },
        create: { studentId: payment.studentId, courseId: payment.courseId },
        update: {},
      }),
    ]);
  } else if (result.status === "FAILED") {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
  }

  return prisma.payment.findUnique({ where: { id: payment.id } });
}

export async function listMyPayments(studentId: string) {
  return prisma.payment.findMany({
    where: { studentId },
    orderBy: { createdAt: "desc" },
    include: { course: { select: { title: true, slug: true } } },
  });
}
