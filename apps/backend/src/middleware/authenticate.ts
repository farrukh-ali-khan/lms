import { Request, Response, NextFunction } from "express";
import { verifyAccessToken } from "../modules/auth/token.utils";
import { UnauthorizedError } from "../utils/AppError";

export function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedError("No token provided");
    }

    const token = header.split(" ")[1];
    const payload = verifyAccessToken(token);
    req.user = { userId: payload.userId, role: payload.role };
    next();
  } catch {
    next(new UnauthorizedError("Invalid or expired token"));
  }
}
