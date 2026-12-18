"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAGED_RENAME_STAGES = exports.DIRECT_RENAME_STAGES = exports.BLOG_APP_VERSIONS = void 0;
/** Three application releases that read and write `articles`, used by the rename scenarios. */
exports.BLOG_APP_VERSIONS = [
    { id: "v1", name: "App v1", note: "Reads and writes title", queries: [
            { name: "read", sql: "SELECT title AS value FROM articles WHERE id = $1" },
            { name: "insert", sql: "INSERT INTO articles (title) VALUES ($1) RETURNING id" },
            { name: "update", sql: "UPDATE articles SET title = $1 WHERE id = $2" },
        ] },
    { id: "v2", name: "App v2", note: "Bridge: writes both columns", queries: [
            { name: "read", sql: "SELECT COALESCE(summary, title) AS value FROM articles WHERE id = $1" },
            { name: "insert", sql: "INSERT INTO articles (title, summary) VALUES ($1, $1) RETURNING id" },
            { name: "update", sql: "UPDATE articles SET title = $1, summary = $1 WHERE id = $2" },
        ] },
    { id: "v3", name: "App v3", note: "Reads and writes summary", queries: [
            { name: "read", sql: "SELECT summary AS value FROM articles WHERE id = $1" },
            { name: "insert", sql: "INSERT INTO articles (summary) VALUES ($1) RETURNING id" },
            { name: "update", sql: "UPDATE articles SET summary = $1 WHERE id = $2" },
        ] },
];
exports.DIRECT_RENAME_STAGES = [
    { label: "Baseline", statements: null, active: ["v1"] },
    { label: "Rename while v1 and v3 overlap", statements: [0, 0], active: ["v1", "v3"] },
    { label: "Rollout complete", statements: null, active: ["v3"] },
];
exports.STAGED_RENAME_STAGES = [
    { label: "Baseline", statements: null, active: ["v1"] },
    { label: "Expand: add summary, relax title", statements: [0, 1], active: ["v1"] },
    { label: "Deploy v2 (dual-write)", statements: null, active: ["v1", "v2"] },
    { label: "Backfill summary from title", statements: [2, 2], active: ["v2"] },
    { label: "Deploy v3 (uses summary)", statements: null, active: ["v2", "v3"] },
    { label: "All instances on v3", statements: null, active: ["v3"] },
    { label: "Contract: drop title", statements: [3, 3], active: ["v3"] },
];
