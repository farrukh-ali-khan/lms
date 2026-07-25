import { createServer } from "http";
import { Server as SocketIOServer } from "socket.io";

import { app } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { ensureBucketExists } from "./config/minio";

// side-effect imports — register BullMQ workers
import "./jobs/email.queue";
import "./jobs/certificate.queue";

const httpServer = createServer(app);

export const io = new SocketIOServer(httpServer, {
  cors: { origin: env.CLIENT_URL, credentials: true },
});

io.on("connection", (socket) => {
  logger.info(`Socket connected: ${socket.id}`);
  socket.on("disconnect", () => logger.info(`Socket disconnected: ${socket.id}`));
});

async function start() {
  await ensureBucketExists();

  httpServer.listen(env.PORT, () => {
    logger.info(`Server running on http://localhost:${env.PORT} [${env.NODE_ENV}]`);
  });
}

start().catch((err) => {
  logger.error("Failed to start server", err);
  process.exit(1);
});
