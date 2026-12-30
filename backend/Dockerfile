# Build from the project folder: docker build -f backend/Dockerfile -t workera-backend .
FROM node:24-bookworm-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/

FROM manifests AS build
RUN npm ci --workspace=backend --no-audit --no-fund
COPY backend backend
RUN npm run build --workspace=backend

# Only what runs, without the compiler and the test tools.
FROM manifests AS packages
RUN npm ci --workspace=backend --omit=dev --no-audit --no-fund && mkdir -p backend/node_modules

FROM node:24-bookworm-slim
ARG APP_VERSION=dev
ENV NODE_ENV=production PORT=3001 APP_VERSION=$APP_VERSION
WORKDIR /app/backend
COPY --from=packages /app/node_modules /app/node_modules
COPY --from=packages /app/backend/node_modules ./node_modules
COPY --from=build /app/backend/dist ./dist
COPY backend/package.json ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
