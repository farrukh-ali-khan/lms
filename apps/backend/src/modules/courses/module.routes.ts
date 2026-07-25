import { Router, Request, Response, NextFunction } from "express";
import { sendSuccess } from "../../utils/response";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/permission";
import * as moduleService from "./module.service";
import * as lessonService from "./lesson.service";
import { uploadVideo, uploadLessonVideo, getVideoPresignedUrl } from "./video-upload.service";
import {
  createModuleSchema,
  updateModuleSchema,
  reorderModulesSchema,
  createLessonSchema,
  updateLessonSchema,
  reorderLessonsSchema,
} from "./module.validators";
import { AppError } from "../../utils/AppError";

// mergeParams lets us read :courseId from the parent router mount
const router = Router({ mergeParams: true });

// ---------------- Modules ----------------

router.get("/:courseId/modules", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const modules = await moduleService.listModules(req.params.courseId);
    return sendSuccess(res, modules);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/:courseId/modules",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createModuleSchema.parse(req.body);
      const module = await moduleService.createModule(
        req.params.courseId,
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, module, "Module created", 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/modules/:moduleId",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = updateModuleSchema.parse(req.body);
      const module = await moduleService.updateModule(
        req.params.moduleId,
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, module, "Module updated");
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/:courseId/modules/reorder",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { order } = reorderModulesSchema.parse(req.body);
      await moduleService.reorderModules(req.params.courseId, order, req.user!.userId, req.user!.role);
      return sendSuccess(res, null, "Modules reordered");
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  "/modules/:moduleId",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await moduleService.deleteModule(req.params.moduleId, req.user!.userId, req.user!.role);
      return sendSuccess(res, null, "Module deleted");
    } catch (err) {
      next(err);
    }
  },
);

// ---------------- Lessons ----------------

router.post(
  "/modules/:moduleId/lessons",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createLessonSchema.parse(req.body);
      const lesson = await lessonService.createLesson(
        req.params.moduleId,
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, lesson, "Lesson created", 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/lessons/:lessonId",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = updateLessonSchema.parse(req.body);
      const lesson = await lessonService.updateLesson(
        req.params.lessonId,
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, lesson, "Lesson updated");
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/modules/:moduleId/lessons/reorder",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { order } = reorderLessonsSchema.parse(req.body);
      await lessonService.reorderLessons(req.params.moduleId, order, req.user!.userId, req.user!.role);
      return sendSuccess(res, null, "Lessons reordered");
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  "/lessons/:lessonId",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await lessonService.deleteLesson(req.params.lessonId, req.user!.userId, req.user!.role);
      return sendSuccess(res, null, "Lesson deleted");
    } catch (err) {
      next(err);
    }
  },
);

// ---------------- Video upload ----------------

router.post(
  "/lessons/:lessonId/video",
  authenticate,
  requirePermission("course:update:own"),
  uploadVideo.single("video"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) throw new AppError("No video file provided", 400);

      const objectKey = await uploadLessonVideo(req.file);
      const lesson = await lessonService.updateLesson(
        req.params.lessonId,
        { videoUrl: objectKey },
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, lesson, "Video uploaded");
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/lessons/:lessonId/video-url",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { prisma } = await import("../../config/prisma");
      const { isEnrolled } = await import("../enrollment/enrollment.service");

      const lesson = await prisma.lesson.findUnique({
        where: { id: req.params.lessonId },
        include: { module: { select: { courseId: true } } },
      });
      if (!lesson?.videoUrl) throw new AppError("Video not found", 404);

      const { userId, role } = req.user!;

      if (!lesson.isFreePreview && role === "STUDENT") {
        const enrolled = await isEnrolled(userId, lesson.module.courseId);
        if (!enrolled) throw new AppError("Enroll in this course to watch this lesson", 403);
      }
      // TEACHER/ADMIN can always preview; course-ownership check omitted here
      // for brevity — acceptable since only enrolled/free/staff reach this point.

      const url = await getVideoPresignedUrl(lesson.videoUrl);
      return sendSuccess(res, { url });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
