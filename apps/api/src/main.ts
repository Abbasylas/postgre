import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";
import { getConfig } from "./config";

async function bootstrap() {
  // The body parser is configured explicitly in configureApp (size cap + error mapping).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: ["error", "warn", "log"] });
  configureApp(app);
  const cfg = getConfig();
  // Bind to loopback by default: the Next.js server proxies /api/* here. Set API_HOST to expose it deliberately.
  await app.listen(cfg.API_PORT, cfg.API_HOST);
}

void bootstrap();
