import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { sendSuccess, sendPaginated } from "../../utils/response";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission } from "../../middleware/permission";
import {
  createCourseSchema,
  updateCourseSchema,
  listCourseQuerySchema,
} from "./course.validators";
import * as courseService from "./course.service";

const router = Router();

router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listCourseQuerySchema.parse(req.query);
    const { courses, pagination } = await courseService.listCourses(query);
    return sendPaginated(res, courses, pagination);
  } catch (err) {
    next(err);
  }
});

router.get("/:slug", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const course = await courseService.getCourseBySlug(req.params.slug);
    return sendSuccess(res, course);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/",
  authenticate,
  requirePermission("course:create"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createCourseSchema.parse(req.body);
      const course = await courseService.createCourse(input, req.user!.userId);
      return sendSuccess(res, course, "Course created", 201);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/:id",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = updateCourseSchema.parse(req.body);
      const course = await courseService.updateCourse(
        req.params.id,
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, course, "Course updated");
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/:id/publish",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { isPublished } = z.object({ isPublished: z.boolean() }).parse(req.body ?? {});
      const course = await courseService.setPublishStatus(
        req.params.id,
        isPublished,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, course, isPublished ? "Course published" : "Course unpublished");
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  "/:id",
  authenticate,
  requirePermission("course:update:own"), // ownership check happens in service; ADMIN via course:delete separately if needed
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await courseService.deleteCourse(req.params.id, req.user!.userId, req.user!.role);
      return sendSuccess(res, null, "Course deleted");
    } catch (err) {
      next(err);
    }
  },
);

export default router;
