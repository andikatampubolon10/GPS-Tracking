# Build dari root repo: docker build -f apps/web/Dockerfile .
FROM node:24-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN npm install -g pnpm@12.16.1

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@gps/web..."

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @gps/shared build && pnpm --filter @gps/web build

WORKDIR /app/apps/web
ENV NODE_ENV=production
EXPOSE 3001
CMD ["pnpm", "exec", "next", "start", "-p", "3001", "-H", "0.0.0.0"]
