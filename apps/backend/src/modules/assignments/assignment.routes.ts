import { Router, Request, Response, NextFunction } from "express";
import { sendSuccess } from "../../utils/response";
import { authenticate } from "../../middleware/authenticate";
import { requirePermission, requireRole } from "../../middleware/permission";
import {
  createAssignmentSchema,
  submitAssignmentSchema,
  gradeSubmissionSchema,
} from "./assignment.validators";
import { uploadAssignmentFiles, uploadAssignmentAttachments } from "./assignment-upload.service";
import * as assignmentService from "./assignment.service";

const router = Router();

router.post(
  "/",
  authenticate,
  requirePermission("course:update:own"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createAssignmentSchema.parse(req.body);
      const assignment = await assignmentService.createAssignment(
        input,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, assignment, "Assignment created", 201);
    } catch (err) {
      next(err);
    }
  },
);

router.get("/course/:courseId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const assignments = await assignmentService.listAssignmentsForCourse(req.params.courseId);
    return sendSuccess(res, assignments);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/:assignmentId/submit",
  authenticate,
  requireRole("STUDENT"),
  uploadAssignmentFiles.array("attachments", 5),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { text } = submitAssignmentSchema.parse(req.body);
      const files = (req.files as Express.Multer.File[]) ?? [];
      const attachments = files.length ? await uploadAssignmentAttachments(files) : [];

      const submission = await assignmentService.submitAssignment(
        req.params.assignmentId,
        req.user!.userId,
        text,
        attachments,
      );
      return sendSuccess(res, submission, "Assignment submitted");
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/:assignmentId/my-submission",
  authenticate,
  requireRole("STUDENT"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const submission = await assignmentService.getMySubmission(
        req.params.assignmentId,
        req.user!.userId,
      );
      return sendSuccess(res, submission);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/:assignmentId/submissions",
  authenticate,
  requirePermission("assignment:grade"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const submissions = await assignmentService.listSubmissions(
        req.params.assignmentId,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, submissions);
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/submissions/:submissionId/grade",
  authenticate,
  requirePermission("assignment:grade"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { marksObtained, feedback } = gradeSubmissionSchema.parse(req.body);
      const submission = await assignmentService.gradeSubmission(
        req.params.submissionId,
        marksObtained,
        feedback,
        req.user!.userId,
        req.user!.role,
      );
      return sendSuccess(res, submission, "Submission graded");
    } catch (err) {
      next(err);
    }
  },
);

export default router;
