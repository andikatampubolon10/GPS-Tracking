# Build dari root repo: docker build -f apps/web/Dockerfile .

# --- Tahap build: dependensi lengkap, hasilnya output standalone Next ---
FROM node:24-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN npm install -g pnpm@12.16.1
WORKDIR /app

# Semua manifest workspace disalin agar lockfile tetap konsisten, tetapi hanya dependensi web yang dipasang.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .pnpmfile.cjs ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@gps/web..."

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @gps/shared build && NEXT_STANDALONE=1 pnpm --filter @gps/web build

# --- Tahap runtime: hanya server standalone dan aset statis ---
FROM node:24-slim
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3001 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3001
CMD ["node", "apps/web/server.js"]
