"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.severityRank = exports.SEVERITY_ORDER = void 0;
exports.SEVERITY_ORDER = ["info", "low", "medium", "high", "critical"];
const severityRank = (s) => exports.SEVERITY_ORDER.indexOf(s);
exports.severityRank = severityRank;
