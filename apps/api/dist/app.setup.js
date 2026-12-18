"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.configureApp = configureApp;
const express_1 = require("express");
const config_1 = require("./config");
/** Shared by main.ts and the integration tests so both run the identical pipeline. */
function configureApp(app) {
    const express = app;
    express.setGlobalPrefix("api");
    express.disable("x-powered-by");
    express.set("trust proxy", false);
    // Hard body cap (a SQL field plus JSON overhead). Larger bodies are rejected with 413 before parsing.
    express.use((0, express_1.json)({ limit: (0, config_1.getConfig)().MAX_SQL_BYTES * 2 }));
}
