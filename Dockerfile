# ---- build the web app ----
FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- server deps ----
FROM node:22-bookworm-slim AS deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev

# ---- runtime ----
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps /app/server/node_modules ./server/node_modules
COPY server/ ./server/
COPY --from=web /app/web/dist ./web/dist

ENV NODE_ENV=production \
    PORT=8484 \
    TORRENT_PORT=6881 \
    DATA_DIR=/config \
    LIBRARY_DIR=/audiobooks \
    DOWNLOADS_DIR=/downloads \
    WEB_DIST=/app/web/dist

VOLUME ["/config", "/audiobooks", "/downloads"]
EXPOSE 8484 6881 6881/udp
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server/src/index.js"]
