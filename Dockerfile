# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:26-alpine

# Browser bundle. The output is the same on every CPU, so build it natively even when cross-building.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY vite.config.js ./
COPY client ./client
RUN npm run build

# The package files without the version number, so that a release does not recompile the worker.
FROM ${NODE_IMAGE} AS manifest
WORKDIR /app
COPY package.json package-lock.json ./
RUN node -e 'const fs = require("fs"); for (const f of ["package.json", "package-lock.json"]) { const j = JSON.parse(fs.readFileSync(f)); j.version = "0.0.0"; if (j.packages) j.packages[""].version = "0.0.0"; fs.writeFileSync(f, JSON.stringify(j)); }'

# Production dependencies. mediasoup's prebuilt worker needs glibc, so compile it for musl.
# This stage only sees the package files: changing app code does not recompile the worker.
FROM ${NODE_IMAGE} AS deps
RUN apk add --no-cache g++ make linux-headers python3 py3-pip
WORKDIR /app
COPY --from=manifest /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
# Run the install script by hand, so it works whether or not npm allows dependency scripts.
# Only the compiled binary is kept from worker/.
RUN cd node_modules/mediasoup \
 && MEDIASOUP_SKIP_WORKER_PREBUILT_DOWNLOAD=true node npm-scripts.mjs postinstall \
 && strip worker/out/Release/mediasoup-worker \
 && find worker -mindepth 1 -maxdepth 1 ! -name out -exec rm -rf {} + \
 && find worker/out -mindepth 1 -maxdepth 1 ! -name Release -exec rm -rf {} + \
 && find worker/out/Release -mindepth 1 ! -name mediasoup-worker -delete

FROM ${NODE_IMAGE}
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY --from=web /app/dist ./dist
# A new named volume inherits this ownership.
RUN mkdir -m 700 /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3000 44444/tcp 44444/udp
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=1s \
  CMD wget -q -O /dev/null ${TLS_CERT:+--no-check-certificate} "http${TLS_CERT:+s}://127.0.0.1:${PORT:-3000}/healthz" || exit 1
CMD ["node", "src/index.js"]
