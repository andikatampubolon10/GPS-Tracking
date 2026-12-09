# Build dari root repo: docker build -f apps/api/Dockerfile .
FROM node:24-slim

ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN npm install -g pnpm@12.16.1

WORKDIR /app

# Semua manifest workspace disalin agar lockfile tetap konsisten, tetapi hanya dependensi api yang dipasang.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@gps/api..."

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @gps/shared build && pnpm --filter @gps/api build

WORKDIR /app/apps/api
ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
