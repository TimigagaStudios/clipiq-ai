FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates python3 python3-pip curl \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY worker/ /app/

ENV NODE_ENV=production
ENV CLIPIQ_YTDLP_COMMAND=/usr/local/bin/yt-dlp
CMD ["node", "/app/worker.mjs"]
