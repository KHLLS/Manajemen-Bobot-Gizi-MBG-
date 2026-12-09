FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ca-certificates \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

ENV CHROME_BIN=/usr/bin/chromium \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    OPENWA_DATA_DIR=/app/data

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY index.js ./
RUN mkdir -p /app/data

CMD ["node", "index.js"]
