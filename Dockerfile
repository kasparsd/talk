# syntax=docker/dockerfile:1
ARG ALPINE=3.24
FROM --platform=$BUILDPLATFORM node:26-alpine${ALPINE} AS manifest
WORKDIR /app
COPY package.json package-lock.json ./
# A version-only release does not change either dependency tree.
RUN node -e 'const fs = require("fs"); for (const f of ["package.json", "package-lock.json"]) { const j = JSON.parse(fs.readFileSync(f)); j.version = "0.0.0"; if (j.packages) j.packages[""].version = "0.0.0"; fs.writeFileSync(f, JSON.stringify(j)); }'

FROM --platform=$BUILDPLATFORM node:26-alpine${ALPINE} AS web
WORKDIR /app
COPY --from=manifest /app/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY vite.config.js ./
COPY client ./client
RUN npm run build

FROM node:26-alpine${ALPINE} AS node
FROM node AS deps
WORKDIR /app
COPY --from=manifest /app/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# Only changes to the native sources or toolchain invalidate this expensive build.
FROM alpine:${ALPINE} AS worker
RUN apk add --no-cache g++ make linux-headers python3 py3-pip py3-invoke
WORKDIR /worker
COPY --from=deps /app/node_modules/mediasoup/worker/ ./
RUN python3 -m invoke mediasoup-worker && strip out/Release/mediasoup-worker \
 && mv out/Release/mediasoup-worker /mediasoup-worker && rm -rf out

FROM deps AS runtime-deps
# node-fetch and tar are only used by mediasoup's installer.
RUN cd node_modules && rm -rf mediasoup/worker mediasoup/npm-scripts.mjs \
    node-fetch data-uri-to-buffer fetch-blob node-domexception web-streams-polyfill formdata-polyfill tar

FROM alpine:${ALPINE}
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
RUN apk add --no-cache libstdc++ libatomic && addgroup -g 1000 node && adduser -D -u 1000 -G node node \
 && mkdir -m 700 /data && chown node:node /data
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=worker /mediasoup-worker ./node_modules/mediasoup/worker/out/Release/mediasoup-worker
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=web /app/dist ./dist
COPY src ./src
COPY package.json ./
# Last, so a new commit does not rebuild anything above.
ARG REVISION=
ENV REVISION=$REVISION
VOLUME /data
USER node
EXPOSE 3000 44444/tcp 44444/udp
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=1s \
  CMD wget -q -O /dev/null ${TLS_CERT:+--no-check-certificate} "http${TLS_CERT:+s}://127.0.0.1:${PORT:-3000}/healthz" || exit 1
CMD ["node", "src/index.js"]
