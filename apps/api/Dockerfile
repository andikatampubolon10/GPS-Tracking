# Build dari root repo: docker build -f apps/api/Dockerfile .

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN npm install -g pnpm@12.16.1
WORKDIR /app
# Semua manifest workspace disalin agar lockfile tetap konsisten. node-linker isolated agar --filter
# benar-benar hanya memasang dependensi api (mode hoisted ikut memasang paket Expo/React Native).
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .pnpmfile.cjs ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/

# --- Tahap build: dependensi lengkap untuk kompilasi TypeScript ---
FROM base AS build
RUN pnpm install --frozen-lockfile --node-linker=isolated --filter "@gps/api..."
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @gps/shared build && pnpm --filter @gps/api build

# --- Dependensi produksi saja (tanpa TypeScript, Nest CLI, drizzle-kit, dll.) ---
FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --node-linker=isolated --filter "@gps/api..."

# --- Tahap runtime ---
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app ./
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/drizzle apps/api/drizzle
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
