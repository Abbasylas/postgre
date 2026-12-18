"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.uuidPipe = exports.ZodPipe = void 0;
const validators_1 = require("../validators");
/** Validates and parses with zod. A ZodError is turned into 422 VALIDATION_FAILED by the exception filter. */
class ZodPipe {
    schema;
    constructor(schema) {
        this.schema = schema;
    }
    transform(value) {
        return this.schema.parse(value);
    }
}
exports.ZodPipe = ZodPipe;
exports.uuidPipe = new ZodPipe(validators_1.idParam);
