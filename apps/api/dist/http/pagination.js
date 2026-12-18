"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.queryObject = exports.pageQuery = void 0;
exports.paginate = paginate;
const zod_1 = require("zod");
exports.pageQuery = zod_1.z.object({
    page: zod_1.z.coerce.number().int().min(1).default(1),
    pageSize: zod_1.z.coerce.number().int().min(1).max(100).default(20),
});
function paginate(all, page, pageSize) {
    return { items: all.slice((page - 1) * pageSize, page * pageSize), total: all.length, page, pageSize };
}
const queryObject = (req) => Object.fromEntries(new URL(req.url).searchParams);
exports.queryObject = queryObject;
