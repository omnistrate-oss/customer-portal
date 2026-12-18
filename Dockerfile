# syntax = docker/dockerfile:1

# ---------- base: shared Node Alpine image ----------
FROM node:22.21.0-alpine@sha256:bd26af08779f746650d95a2e4d653b0fd3c8030c44284b6b98d701c9b5eb66b9 AS base
WORKDIR /app
ENV NODE_ENV="production"
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare yarn@4.5.0 --activate

# ---------- deps: install ALL dependencies for build ----------
# Install scripts are disabled to prevent supply-chain attacks via malicious
# postinstall scripts (e.g., the March 31, 2026 axios npm compromise:
# axios@1.14.1 / axios@0.30.4 pulled in plain-crypto-js@4.2.1, whose
# postinstall hook deployed a cross-platform RAT). Scripts are then
# re-enabled only for the explicit allowlist of trusted native packages.
# Allowlist (must be security-reviewed before adding):
#   sharp                                       — libvips native binary
#   tree-sitter, tree-sitter-json,
#   @tree-sitter-grammars/tree-sitter-yaml      — native parsers used by swagger-ui-react
FROM base AS deps
RUN apk add --no-cache python3 make g++
COPY --link package.json yarn.lock .yarnrc.yml ./
COPY --link .yarn .yarn
RUN YARN_ENABLE_SCRIPTS=false yarn install --immutable --network-timeout 1000000 \
 && yarn rebuild sharp tree-sitter tree-sitter-json @tree-sitter-grammars/tree-sitter-yaml

# ---------- build: compile the Next.js application ----------
FROM deps AS build
COPY --link . .
RUN yarn run build

# ---------- prod-deps: production-only node_modules from a clean state ----------
# Must be FROM base (not FROM deps) — `yarn workspaces focus` only adds, it
# never removes existing entries, so inheriting `deps` would leave devDeps in
# place and prune nothing. From a clean state, --production installs only the
# `dependencies` field of package.json (skipping devDependencies entirely).
FROM base AS prod-deps
RUN apk add --no-cache python3 make g++
COPY --link package.json yarn.lock .yarnrc.yml ./
COPY --link .yarn .yarn
RUN YARN_ENABLE_SCRIPTS=false yarn workspaces focus --all --production \
 && npm rebuild sharp tree-sitter tree-sitter-json @tree-sitter-grammars/tree-sitter-yaml

# ---------- runner: minimal production image ----------
FROM base AS runner

ARG APP_VERSION="dev"
ENV APP_VERSION=$APP_VERSION

# Default console layout of the image. On the nmc2-console-layout branch it is
# nmc2, which selects the console shell with the NMC² brand. The master image
# builds with an empty value, which keeps the default portal layout. The value is
# read at request time, so a container can still override it with
# PORTAL_CONSOLE_LAYOUT, for example PORTAL_CONSOLE_LAYOUT=default.
ARG PORTAL_CONSOLE_LAYOUT_DEFAULT="nmc2"
ENV PORTAL_CONSOLE_LAYOUT=$PORTAL_CONSOLE_LAYOUT_DEFAULT

# Upgrade the Alpine packages to take OS security fixes newer than the pinned
# base image, and remove npm, npx, corepack and yarn. The server runs with node
# alone, and those tools carry their own vulnerable dependencies.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/pnpm /usr/local/bin/pnpx \
      /root/.cache

# The image runs as the base image's non-root node user (UID 1000, GID 1000).
# Omnistrate runs hosted portal containers with that UID and GID, so the files
# and the runtime .next/cache stay writable for the user that actually runs.
COPY --from=prod-deps --chown=1000:1000 /app/node_modules ./node_modules
COPY --from=build     --chown=1000:1000 /app/.next ./.next
COPY --from=build     --chown=1000:1000 /app/public ./public
COPY --from=build     --chown=1000:1000 /app/server.js ./server.js
COPY --from=build     --chown=1000:1000 /app/next.config.js ./next.config.js
COPY --from=build     --chown=1000:1000 /app/src/server ./src/server
COPY --from=build     --chown=1000:1000 /app/src/axios.js ./src/axios.js
COPY --from=build     --chown=1000:1000 /app/package.json ./package.json

# A numeric user lets Kubernetes enforce runAsNonRoot on this image.
USER 1000:1000
EXPOSE 8080

CMD [ "node", "server.js" ]
