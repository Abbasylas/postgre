"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsController = void 0;
const common_1 = require("@nestjs/common");
const actor_guard_1 = require("../http/actor.guard");
const zod_pipe_1 = require("../http/zod.pipe");
const validators_1 = require("../validators");
const reports_service_1 = require("./reports.service");
let ReportsController = class ReportsController {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    async get(actor, id, q, res) {
        const r = await this.svc.buildReport(actor, id, q.format, q.runId);
        res.set({ "Content-Type": r.contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        if (q.format !== "html")
            res.set("Content-Disposition", `attachment; filename="${r.filename}"`);
        // The HTML report carries its own strict CSP; this header also blocks scripts if the file is served inline.
        else
            res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
        return r.body;
    }
};
exports.ReportsController = ReportsController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, actor_guard_1.CurrentActor)()),
    __param(1, (0, common_1.Param)("id", zod_pipe_1.uuidPipe)),
    __param(2, (0, common_1.Query)(new zod_pipe_1.ZodPipe(validators_1.reportQuery))),
    __param(3, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object, Object]),
    __metadata("design:returntype", Promise)
], ReportsController.prototype, "get", null);
exports.ReportsController = ReportsController = __decorate([
    (0, common_1.Controller)("migrations/:id/report"),
    __param(0, (0, common_1.Inject)(reports_service_1.ReportsService)),
    __metadata("design:paramtypes", [reports_service_1.ReportsService])
], ReportsController);
