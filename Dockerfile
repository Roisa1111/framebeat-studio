FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates chromium fonts-noto-cjk fonts-dejavu-core python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && printf '%s\n' '#!/bin/sh' 'exec /usr/bin/chromium --no-sandbox "$@"' > /usr/local/bin/framebeat-chromium \
    && chmod 755 /usr/local/bin/framebeat-chromium

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund \
    && chmod a+x "$(node -p "require('@ffprobe-installer/ffprobe').path")"

COPY vendor/music-mv/requirements.txt /tmp/music-mv-requirements.txt
RUN python3 -m venv /opt/framebeat-python \
    && /opt/framebeat-python/bin/pip install --no-cache-dir -r /tmp/music-mv-requirements.txt faster-whisper==1.2.1

COPY . .
RUN npm run build && install -d -o node -g node /app/.mv-jobs

ENV NODE_ENV=production \
    CHROME_PATH=/usr/local/bin/framebeat-chromium \
    MUSIC_MV_PYTHON=/opt/framebeat-python/bin/python \
    FRAMEBEAT_LYRICS_PYTHON=/opt/framebeat-python/bin/python \
    FRAMEBEAT_WHISPER_BACKEND=faster-whisper \
    FRAMEBEAT_WHISPER_MODEL=small \
    HF_HOME=/app/.mv-jobs/model-cache

USER node
CMD ["node", "server/index.js"]
