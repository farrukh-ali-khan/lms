import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";

import { env } from "./config/env";
import { httpLogStream } from "./config/logger";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

import healthRoute from "./routes/health.route";
import authRoutes from "./modules/auth/auth.routes";
import categoryRoutes from "./modules/courses/category.routes";
import courseRoutes from "./modules/courses/course.routes";
import moduleRoutes from "./modules/courses/module.routes";
import enrollmentRoutes from "./modules/enrollment/enrollment.routes";
import quizRoutes from "./modules/quizzes/quiz.routes";
import assignmentRoutes from "./modules/assignments/assignment.routes";
import classRoutes from "./modules/classes/class.routes";
import certificateRoutes from "./modules/certificates/certificate.routes";
import reviewRoutes from "./modules/reviews/review.routes";
import paymentRoutes from "./modules/payments/payment.routes";
import auditRoutes from "./modules/audit/audit.routes";
import discussionRoutes from "./modules/discussions/discussion.routes";
import adminRoutes from "./modules/admin/admin.routes";

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("combined", { stream: httpLogStream }));

app.use("/api", healthRoute);
app.use("/api/auth", authRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/courses", moduleRoutes);
app.use("/api/enrollments", enrollmentRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/classes", classRoutes);
app.use("/api/certificates", certificateRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/discussions", discussionRoutes);
app.use("/api/admin", adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
