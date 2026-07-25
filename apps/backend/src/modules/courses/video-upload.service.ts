import multer from "multer";
import crypto from "crypto";
import path from "path";
import { minioClient, MINIO_BUCKET, buildObjectKey, STORAGE_FOLDERS } from "../../config/minio";
import { AppError } from "../../utils/AppError";

const ALLOWED_VIDEO_MIME = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_VIDEO_SIZE = 500 * 1024 * 1024; // 500MB

export const uploadVideo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_VIDEO_MIME.has(file.mimetype)) {
      return cb(new AppError("Invalid file type. Allowed: mp4, webm, mov", 400));
    }
    cb(null, true);
  },
});

export async function uploadLessonVideo(file: Express.Multer.File): Promise<string> {
  const randomName = `${crypto.randomBytes(16).toString("hex")}${path.extname(file.originalname)}`;
  const objectKey = buildObjectKey(STORAGE_FOLDERS.videos, randomName);

  await minioClient.putObject(MINIO_BUCKET, objectKey, file.buffer, file.size, {
    "Content-Type": file.mimetype,
  });

  return objectKey; // stored as Lesson.videoUrl (a MinIO object key, per plan section 4)
}

export async function getVideoPresignedUrl(objectKey: string): Promise<string> {
  // 1 hour expiry — regenerated per-request from the frontend, never stored long-term
  return minioClient.presignedGetObject(MINIO_BUCKET, objectKey, 60 * 60);
}
