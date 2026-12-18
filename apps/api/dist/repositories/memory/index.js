"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMemoryRepositories = createMemoryRepositories;
const node_crypto_1 = require("node:crypto");
const errors_1 = require("../../http/errors");
const pagination_1 = require("../../http/pagination");
const newStore = () => ({
    projects: new Map(),
    snapshots: new Map(),
    migrations: new Map(),
    versions: new Map(),
    rollouts: new Map(),
    appVersions: new Map(),
    runs: new Map(),
    rehearsals: new Map(),
    events: [],
});
const c = (v) => structuredClone(v);
const now = () => new Date().toISOString();
const lower = (s) => s.toLowerCase();
const matches = (q, ...fields) => !q || fields.some((f) => lower(f).includes(lower(q)));
function createMemoryRepositories(store = newStore()) {
    const project = (a, id) => {
        const p = store.projects.get(id);
        return p && p.ownerId === a.id ? p : undefined;
    };
    const migration = (a, id) => {
        const m = store.migrations.get(id);
        return m && project(a, m.projectId) ? m : undefined;
    };
    const version = (a, id) => {
        const v = store.versions.get(id);
        return v && migration(a, v.migrationId) ? v : undefined;
    };
    const sortNewest = (xs) => xs.sort((x, y) => (x.createdAt < y.createdAt ? 1 : x.createdAt > y.createdAt ? -1 : 0));
    function dropMigration(id) {
        for (const v of [...store.versions.values()].filter((v) => v.migrationId === id)) {
            for (const r of [...store.runs.values()].reverse().filter((r) => r.migrationVersionId === v.id))
                store.runs.delete(r.id);
            for (const r of [...store.rehearsals.values()].filter((r) => r.migrationVersionId === v.id))
                store.rehearsals.delete(r.id);
            store.rollouts.delete(v.id);
            store.versions.delete(v.id);
        }
        store.migrations.delete(id);
    }
    const repos = {
        projects: {
            async list(a, p) {
                const all = [...store.projects.values()].reverse()
                    .filter((x) => x.ownerId === a.id)
                    .filter((x) => (p.archived ? x.archivedAt !== null : x.archivedAt === null))
                    .filter((x) => !p.environment || x.environment === p.environment)
                    .filter((x) => matches(p.q, x.name, x.description))
                    .sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1));
                return c((0, pagination_1.paginate)(all, p.page, p.pageSize));
            },
            async get(a, id) {
                const p = project(a, id);
                return p ? c(p) : null;
            },
            async create(a, input) {
                if ([...store.projects.values()].some((x) => x.ownerId === a.id && lower(x.name) === lower(input.name)))
                    throw new errors_1.AppError("CONFLICT", "A project with this name already exists.");
                const t = now();
                const p = { id: (0, node_crypto_1.randomUUID)(), ownerId: a.id, ...c(input), archivedAt: null, createdAt: t, updatedAt: t };
                store.projects.set(p.id, p);
                return c(p);
            },
            async update(a, id, patch) {
                const p = project(a, id);
                if (!p)
                    return null;
                if (patch.name && lower(patch.name) !== lower(p.name) && [...store.projects.values()].some((x) => x.ownerId === a.id && x.id !== id && lower(x.name) === lower(patch.name))) {
                    throw new errors_1.AppError("CONFLICT", "A project with this name already exists.");
                }
                const { archived, ...rest } = patch;
                Object.assign(p, c(rest));
                if (archived !== undefined)
                    p.archivedAt = archived ? now() : null;
                p.updatedAt = now();
                return c(p);
            },
            async delete(a, id) {
                if (!project(a, id))
                    return false;
                for (const m of [...store.migrations.values()].filter((m) => m.projectId === id))
                    dropMigration(m.id);
                for (const s of [...store.snapshots.values()].filter((s) => s.projectId === id))
                    store.snapshots.delete(s.id);
                for (const v of [...store.appVersions.values()].filter((v) => v.projectId === id))
                    store.appVersions.delete(v.id);
                store.events = store.events.filter((e) => e.projectId !== id);
                store.projects.delete(id);
                return true;
            },
        },
        snapshots: {
            async list(a, projectId) {
                if (!project(a, projectId))
                    return null;
                return c([...store.snapshots.values()].filter((s) => s.projectId === projectId).sort((x, y) => y.version - x.version));
            },
            async get(a, id) {
                const s = store.snapshots.get(id);
                return s && project(a, s.projectId) ? c(s) : null;
            },
            async latest(a, projectId) {
                if (!project(a, projectId))
                    return null;
                const all = [...store.snapshots.values()].filter((s) => s.projectId === projectId).sort((x, y) => y.version - x.version);
                return all[0] ? c(all[0]) : null;
            },
            async create(a, projectId, input) {
                if (!project(a, projectId))
                    return null;
                const n = [...store.snapshots.values()].filter((s) => s.projectId === projectId).reduce((m, s) => Math.max(m, s.version), 0) + 1;
                const s = { id: (0, node_crypto_1.randomUUID)(), projectId, version: n, ...c(input), createdAt: now() };
                store.snapshots.set(s.id, s);
                return c(s);
            },
        },
        migrations: {
            async list(a, projectId, p) {
                if (!project(a, projectId))
                    return null;
                const all = [...store.migrations.values()].reverse()
                    .filter((m) => m.projectId === projectId)
                    .filter((m) => !p.status || m.status === p.status)
                    .filter((m) => matches(p.q, m.name))
                    .sort((x, y) => (x.updatedAt < y.updatedAt ? 1 : -1));
                return c((0, pagination_1.paginate)(all, p.page, p.pageSize));
            },
            async listAll(a) {
                return c([...store.migrations.values()].filter((m) => project(a, m.projectId)));
            },
            async get(a, id) {
                const m = migration(a, id);
                return m ? c(m) : null;
            },
            async create(a, projectId, input) {
                if (!project(a, projectId))
                    return null;
                if ([...store.migrations.values()].some((m) => m.projectId === projectId && lower(m.name) === lower(input.name)))
                    throw new errors_1.AppError("CONFLICT", "A migration with this name already exists in the project.");
                const snap = store.snapshots.get(input.baseSnapshotId);
                if (!snap || snap.projectId !== projectId)
                    throw new errors_1.AppError("BAD_REQUEST", "The base schema snapshot does not belong to this project.");
                const t = now();
                const mid = (0, node_crypto_1.randomUUID)();
                const v = { id: (0, node_crypto_1.randomUUID)(), migrationId: mid, version: 1, sql: input.sql, baseSnapshotId: input.baseSnapshotId, createdBy: a.id, createdAt: t };
                const m = { id: mid, projectId, name: input.name, status: "draft", currentVersionId: v.id, createdAt: t, updatedAt: t };
                store.migrations.set(m.id, m);
                store.versions.set(v.id, v);
                return c({ migration: m, version: v });
            },
            async rename(a, id, name) {
                const m = migration(a, id);
                if (!m)
                    return null;
                if ([...store.migrations.values()].some((x) => x.projectId === m.projectId && x.id !== id && lower(x.name) === lower(name)))
                    throw new errors_1.AppError("CONFLICT", "A migration with this name already exists in the project.");
                m.name = name;
                m.updatedAt = now();
                return c(m);
            },
            async addVersion(a, id, input) {
                const m = migration(a, id);
                if (!m)
                    return null;
                const snap = store.snapshots.get(input.baseSnapshotId);
                if (!snap || snap.projectId !== m.projectId)
                    throw new errors_1.AppError("BAD_REQUEST", "The base schema snapshot does not belong to this project.");
                const n = [...store.versions.values()].filter((v) => v.migrationId === id).reduce((x, v) => Math.max(x, v.version), 0) + 1;
                const v = { id: (0, node_crypto_1.randomUUID)(), migrationId: id, version: n, sql: input.sql, baseSnapshotId: input.baseSnapshotId, createdBy: a.id, createdAt: now() };
                store.versions.set(v.id, v);
                m.currentVersionId = v.id;
                m.status = "draft";
                m.updatedAt = v.createdAt;
                return c({ migration: m, version: v });
            },
            async setStatus(a, id, status) {
                const m = migration(a, id);
                if (!m)
                    return null;
                m.status = status;
                m.updatedAt = now();
                return c(m);
            },
            async delete(a, id) {
                if (!migration(a, id))
                    return false;
                dropMigration(id);
                return true;
            },
            async versions(a, id) {
                if (!migration(a, id))
                    return null;
                return c([...store.versions.values()].filter((v) => v.migrationId === id).sort((x, y) => y.version - x.version));
            },
            async getVersion(a, id) {
                const v = version(a, id);
                return v ? c(v) : null;
            },
            async getRollout(a, id) {
                if (!version(a, id))
                    return null;
                return c(store.rollouts.get(id) ?? []);
            },
            async setRollout(a, id, stages) {
                if (!version(a, id))
                    return false;
                store.rollouts.set(id, c(stages));
                return true;
            },
        },
        appVersions: {
            async list(a, projectId) {
                if (!project(a, projectId))
                    return null;
                return c([...store.appVersions.values()].filter((v) => v.projectId === projectId).sort((x, y) => x.position - y.position));
            },
            async get(a, id) {
                const v = store.appVersions.get(id);
                return v && project(a, v.projectId) ? c(v) : null;
            },
            async create(a, projectId, input) {
                if (!project(a, projectId))
                    return null;
                const siblings = [...store.appVersions.values()].filter((v) => v.projectId === projectId);
                if (siblings.some((v) => lower(v.name) === lower(input.name)))
                    throw new errors_1.AppError("CONFLICT", "An app version with this name already exists.");
                const t = now();
                const v = { ...c(input), id: (0, node_crypto_1.randomUUID)(), projectId, position: siblings.length, createdAt: t, updatedAt: t };
                store.appVersions.set(v.id, v);
                return c(v);
            },
            async update(a, id, patch) {
                const v = store.appVersions.get(id);
                if (!v || !project(a, v.projectId))
                    return null;
                if (patch.name && [...store.appVersions.values()].some((x) => x.projectId === v.projectId && x.id !== id && lower(x.name) === lower(patch.name)))
                    throw new errors_1.AppError("CONFLICT", "An app version with this name already exists.");
                Object.assign(v, c(patch));
                v.updatedAt = now();
                return c(v);
            },
            async delete(a, id) {
                const v = store.appVersions.get(id);
                if (!v || !project(a, v.projectId))
                    return false;
                store.appVersions.delete(id);
                return true;
            },
        },
        analyses: {
            async create(a, run) {
                if (!version(a, run.migrationVersionId))
                    return null;
                const r = { ...c(run), id: (0, node_crypto_1.randomUUID)() };
                store.runs.set(r.id, r);
                return c(r);
            },
            async get(a, id) {
                const r = store.runs.get(id);
                return r && version(a, r.migrationVersionId) ? c(r) : null;
            },
            async latestForVersion(a, versionId) {
                if (!version(a, versionId))
                    return null;
                const all = [...store.runs.values()].reverse().filter((r) => r.migrationVersionId === versionId).sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1));
                return all[0] ? c(all[0]) : null;
            },
            async listForVersion(a, versionId) {
                if (!version(a, versionId))
                    return [];
                return c([...store.runs.values()].reverse().filter((r) => r.migrationVersionId === versionId).sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1)));
            },
            async recent(a, limit) {
                return c([...store.runs.values()].reverse().filter((r) => version(a, r.migrationVersionId)).sort((x, y) => (x.startedAt < y.startedAt ? 1 : -1)).slice(0, limit));
            },
        },
        rehearsals: {
            async listForMigration(a, migrationId) {
                if (!migration(a, migrationId))
                    return null;
                const vids = new Set([...store.versions.values()].filter((v) => v.migrationId === migrationId).map((v) => v.id));
                return c(sortNewest([...store.rehearsals.values()].filter((r) => vids.has(r.migrationVersionId))));
            },
            async get(a, id) {
                const r = store.rehearsals.get(id);
                return r && version(a, r.migrationVersionId) ? c(r) : null;
            },
            async requestCancel(a, id) {
                const r = store.rehearsals.get(id);
                if (!r || !version(a, r.migrationVersionId))
                    return null;
                if (r.status === "queued" || r.status === "running")
                    r.cancelRequestedAt = now();
                return c(r);
            },
        },
        activity: {
            async record(a, projectId, e) {
                if (!project(a, projectId))
                    return;
                store.events.push({ ...c(e), id: (0, node_crypto_1.randomUUID)(), projectId, actorId: a.id, createdAt: now() });
            },
            async recent(a, limit, projectId) {
                return c(store.events
                    .filter((e) => (!projectId || e.projectId === projectId) && project(a, e.projectId))
                    .reverse() // insertion order is chronological; ties within a millisecond stay deterministic
                    .slice(0, limit));
            },
        },
    };
    return repos;
}
