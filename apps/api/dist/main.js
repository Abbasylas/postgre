"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
const app_setup_1 = require("./app.setup");
const config_1 = require("./config");
async function bootstrap() {
    // The body parser is configured explicitly in configureApp (size cap + error mapping).
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { bodyParser: false, logger: ["error", "warn", "log"] });
    (0, app_setup_1.configureApp)(app);
    const cfg = (0, config_1.getConfig)();
    // Bind to loopback by default: the Next.js server proxies /api/* here. Set API_HOST to expose it deliberately.
    await app.listen(cfg.API_PORT, cfg.API_HOST);
}
void bootstrap();
