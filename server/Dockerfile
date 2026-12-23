FROM node:22-bookworm-slim

# Install FFmpeg (includes ffprobe) and CA certificates for HTTPS / Cloudflare R2 TLS
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

# Ensure local upload and temporary transcode directories exist
RUN mkdir -p /app/uploads/posters /app/uploads/videos

ENV NODE_ENV=production
EXPOSE 5001

CMD ["npm", "start"]
