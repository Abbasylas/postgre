"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checksum = exports.limits = void 0;
exports.must = must;
exports.assertSqlSize = assertSqlSize;
const node_crypto_1 = require("node:crypto");
const config_1 = require("../config");
const errors_1 = require("../http/errors");
const parse_1 = require("@mrs/core/lib/sql/parse");
const limits = () => ({ ...parse_1.DEFAULT_LIMITS, maxBytes: (0, config_1.getConfig)().MAX_SQL_BYTES, maxStatements: (0, config_1.getConfig)().MAX_STATEMENTS });
exports.limits = limits;
const checksum = (sql) => (0, node_crypto_1.createHash)("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
exports.checksum = checksum;
function must(v, what) {
    if (v === null || v === undefined)
        throw (0, errors_1.notFound)(what);
    return v;
}
function assertSqlSize(sql) {
    const max = (0, config_1.getConfig)().MAX_SQL_BYTES;
    if (Buffer.byteLength(sql, "utf8") > max)
        throw new errors_1.AppError("PAYLOAD_TOO_LARGE", `SQL is larger than ${max} bytes.`);
}
