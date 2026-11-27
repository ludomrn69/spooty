FROM node:22-bookworm-slim AS builder
WORKDIR /spooty
COPY . .
RUN npm ci
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /spooty
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg python3 python3-pip ca-certificates \
 && pip3 install --no-cache-dir --break-system-packages "yt-dlp[default]" \
 && apt-get purge -y python3-pip && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
COPY --from=builder /spooty/dist .
# Only the manifests are needed to install the production dependencies
COPY --from=builder /spooty/package.json /spooty/package-lock.json ./
COPY --from=builder /spooty/src/backend/package.json ./src/backend/package.json
COPY --from=builder /spooty/src/frontend/package.json ./src/frontend/package.json
COPY --from=builder /spooty/src/backend/.env.docker ./.env
RUN npm ci --omit=dev && rm -rf src package.json package-lock.json
EXPOSE 3000
CMD ["node", "backend/main.js"]
