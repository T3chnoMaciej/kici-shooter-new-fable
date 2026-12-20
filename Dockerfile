# Kici-Shooter 67 - dedicated server + web client in one small image.
#
#   docker build -t kici-shooter-67 .
#   docker run -d --name kici -p 6767:6767 -v kici-data:/data kici-shooter-67
#
# Then open http://localhost:6767 . Details: docs/BUILDING.md

# --- build stage: Vite client (dist/) + esbuild server bundle (dist-server/server.cjs) ---------------
FROM node:22-alpine AS build
WORKDIR /app
# The desktop shell is not built here: do not download the Electron binary.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
RUN npm run build

# --- runtime stage: the server bundle has no node_modules dependencies ---------------------------------
FROM node:22-alpine
ENV NODE_ENV=production \
    PORT=6767 \
    KICI_DATA_DIR=/data \
    KICI_STATIC_DIR=/app/dist
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /data && chown node:node /data
USER node
# leaderboard.json lives here
VOLUME /data
EXPOSE 6767
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" > /dev/null || exit 1
CMD ["node", "dist-server/server.cjs"]
