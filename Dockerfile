# syntax=docker/dockerfile:1
# Multi-stage build: NestJS API, Next.js web and the rehearsal worker. Not built by this repository's tooling.
FROM node:22-slim AS base
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY . .
# Next.js bakes the /api rewrite target at build time: it must be known here.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN pnpm build

FROM node:22-slim AS api
WORKDIR /repo
COPY --from=base --chown=root:root /repo /repo
USER node
ENV NODE_ENV=production API_HOST=0.0.0.0
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]

FROM node:22-slim AS web
WORKDIR /repo/apps/web
COPY --from=base --chown=root:root /repo /repo
USER node
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000
# node directly (not pnpm/corepack): the runtime root filesystem is read-only.
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]

FROM node:22-slim AS worker
WORKDIR /repo
COPY --from=base --chown=root:root /repo /repo
USER node
ENV NODE_ENV=production
CMD ["node", "apps/api/dist/rehearsal/main.js"]
