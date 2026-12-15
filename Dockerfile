# Inventory API image.
# Jenkins passes APP_VERSION, GIT_COMMIT and BUILD_NUMBER as build args, so
# every image can tell you exactly which build produced it (GET /version).
#
# Order matters for the build cache: once a layer changes, every layer after
# it is rebuilt. So the lines go from "rarely changes" to "changes every build".
FROM node:22-alpine

# Fixed settings: the same on every build, so this layer is always cached.
ENV NODE_ENV=production \
    PORT=3000

WORKDIR /usr/app

# Dependencies first: this layer stays cached until package*.json changes.
# npm ci installs exactly what package-lock.json says; --omit=dev leaves
# out mocha, nyc and the other test tools.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# The code: changes on most commits.
COPY src/ src/
COPY public/ public/

# Build metadata last: it differs on every Jenkins build. Declared here, after
# npm ci and the code, so a new build number rebuilds only these small layers.
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown
ARG BUILD_NUMBER=local

ENV APP_VERSION=${APP_VERSION} \
    GIT_COMMIT=${GIT_COMMIT} \
    BUILD_NUMBER=${BUILD_NUMBER}

LABEL org.opencontainers.image.version=${APP_VERSION} \
      org.opencontainers.image.revision=${GIT_COMMIT}

# The node image ships a non-root user called "node". Never run as root.
USER node

EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
