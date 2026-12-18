import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json } from "express";
import { getConfig } from "./config";

/** Shared by main.ts and the integration tests so both run the identical pipeline. */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  express.setGlobalPrefix("api");
  express.disable("x-powered-by");
  express.set("trust proxy", false);
  // Hard body cap (a SQL field plus JSON overhead). Larger bodies are rejected with 413 before parsing.
  express.use(json({ limit: getConfig().MAX_SQL_BYTES * 2 }));
}
