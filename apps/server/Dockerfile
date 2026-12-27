# Build from the repository root:  docker build -f apps/server/Dockerfile -t longtail-server .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --include=dev --workspace @longtail/server --workspace @longtail/shared
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build -w @longtail/server

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @longtail/server --workspace @longtail/shared && npm cache clean --force
COPY --from=build /app/apps/server/dist apps/server/dist
COPY apps/server/db apps/server/db
COPY data data
USER node
EXPOSE 4000
CMD ["node", "apps/server/dist/index.js"]
