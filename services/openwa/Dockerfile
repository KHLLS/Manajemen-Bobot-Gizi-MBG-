FROM node:22-bookworm-slim

ENV OPENWA_DATA_DIR=/app/data

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY index.js ./
RUN mkdir -p /app/data

CMD ["node", "index.js"]
