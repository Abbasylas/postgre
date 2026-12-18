# Multi-stage build for the two processes (NestJS API and Next.js web). Not built by this repository's tooling.
FROM node:22-slim AS base
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY . .
# Next.js bakes the /api rewrite target at build time: it must be known here.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN pnpm build

FROM node:22-slim AS api
RUN corepack enable
WORKDIR /repo
COPY --from=base /repo /repo
USER node
ENV NODE_ENV=production API_HOST=0.0.0.0
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]

FROM node:22-slim AS web
RUN corepack enable
WORKDIR /repo
COPY --from=base /repo /repo
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["pnpm", "--filter", "@mrs/web", "start"]

FROM node:22-slim AS worker
RUN corepack enable
WORKDIR /repo
COPY --from=base /repo /repo
USER node
ENV NODE_ENV=production
CMD ["node", "apps/api/dist/rehearsal/main.js"]
