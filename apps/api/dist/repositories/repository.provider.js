"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RepositoryProvider = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("../config");
const errors_1 = require("../http/errors");
const memory_1 = require("./memory");
const demo_seed_1 = require("./demo-seed");
/**
 * Chooses the repositories once per application instance, lazily on first use.
 *  - demo:     in-memory repositories, seeded from the fixtures through the real engine.
 *  - postgres: a real database is REQUIRED. If it is not configured or unreachable this throws
 *              DATABASE_UNAVAILABLE. There is deliberately no fallback to demo data.
 * Nothing here connects to a database at import time, at bootstrap or during `build`: the app (and
 * /api/health) starts even when the database is missing, and data routes then report the failure.
 */
let RepositoryProvider = class RepositoryProvider {
    pending;
    get() {
        if (!this.pending) {
            this.pending = this.build().catch((e) => {
                this.pending = undefined; // never cache a failure: the next request retries
                throw e;
            });
        }
        return this.pending;
    }
    /** Test hook. */
    use(r) {
        this.pending = Promise.resolve(r);
    }
    async build() {
        const cfg = (0, config_1.getConfig)();
        if (cfg.APP_MODE === "postgres") {
            if (!cfg.DATABASE_URL)
                throw new errors_1.AppError("DATABASE_UNAVAILABLE", "APP_MODE=postgres requires DATABASE_URL. The app does not fall back to demo data.");
            // The PostgreSQL repositories are prepared but not enabled until database work is authorized.
            throw new errors_1.AppError("DATABASE_UNAVAILABLE", "The PostgreSQL repositories are not enabled in this build. The app does not fall back to demo data.");
        }
        const repos = (0, memory_1.createMemoryRepositories)();
        await (0, demo_seed_1.seedDemoData)(repos);
        return repos;
    }
};
exports.RepositoryProvider = RepositoryProvider;
exports.RepositoryProvider = RepositoryProvider = __decorate([
    (0, common_1.Injectable)()
], RepositoryProvider);
