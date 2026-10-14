# Video Links download server: Node + yt-dlp + ffmpeg. Works on ARM (Oracle Cloud's free VMs) and Intel.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 curl ca-certificates \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod +x /usr/local/bin/yt-dlp && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server.mjs .
ENV PORT=8787
EXPOSE 8787
# YouTube changes often, so yt-dlp updates itself each time the container starts.
CMD ["sh", "-c", "yt-dlp -U || true; exec node server.mjs"]
