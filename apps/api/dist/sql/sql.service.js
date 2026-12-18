"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SqlService = void 0;
const common_1 = require("@nestjs/common");
const parse_1 = require("@mrs/core/lib/sql/parse");
const registry_1 = require("@mrs/core/features/analysis/handlers/registry");
const utils_1 = require("../common/utils");
/** Stateless parse + classify for editor feedback. Parses only: it never executes and stores nothing. */
let SqlService = class SqlService {
    async validateSql(sql) {
        const out = await (0, parse_1.parseSql)(sql, (0, utils_1.limits)());
        if (!out.ok)
            return { valid: false, error: out.error, statements: [] };
        return {
            valid: true,
            error: null,
            statements: out.statements.map((s) => ({ index: s.index, kind: s.kind, startLine: s.startLine, endLine: s.endLine, modelled: s.kind in registry_1.HANDLERS })),
        };
    }
};
exports.SqlService = SqlService;
exports.SqlService = SqlService = __decorate([
    (0, common_1.Injectable)()
], SqlService);
