FROM node:22-alpine

ENV NODE_ENV=production \
    TZ=Europe/Rome

WORKDIR /app

COPY server/package.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY server/src ./src
COPY server/web ./web

USER 1000:1000

# Runs with network_mode: host — this is documentation only.
EXPOSE 8077

CMD ["node", "src/index.js"]
