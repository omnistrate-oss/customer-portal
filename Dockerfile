# syntax = docker/dockerfile:1

# ---------- base: shared Node image for the build stages ----------
# Debian, not Alpine: the runner below is distroless Debian (glibc), so native
# modules must be built against glibc. Both images are pinned by digest on a
# floating major tag; Dependabot bumps the digests, which is how the image
# picks up new Node 24 minor and patch releases.
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS base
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
# CXXFLAGS: tree-sitter 0.21 ships no linux-arm64 prebuilt binary, so it
# compiles there, and its build file asks for C++17 while Node 24's headers
# need C++20. The flag is appended last, so it wins.
FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY --link package.json yarn.lock .yarnrc.yml ./
COPY --link .yarn .yarn
RUN YARN_ENABLE_SCRIPTS=false yarn install --immutable --network-timeout 1000000 \
 && CXXFLAGS="-std=c++20" yarn rebuild sharp tree-sitter tree-sitter-json @tree-sitter-grammars/tree-sitter-yaml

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
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY --link package.json yarn.lock .yarnrc.yml ./
COPY --link .yarn .yarn
RUN YARN_ENABLE_SCRIPTS=false yarn workspaces focus --all --production \
 && CXXFLAGS="-std=c++20" npm rebuild sharp tree-sitter tree-sitter-json @tree-sitter-grammars/tree-sitter-yaml \
 # node-gyp (and tar, which only node-gyp uses) compiles native modules. That
 # is finished by now, so keep the build tooling out of the runtime image.
 && rm -rf node_modules/node-gyp node_modules/tar node_modules/.bin/node-gyp

# ---------- runner: minimal production image ----------
# Distroless: Node, glibc, OpenSSL and CA certificates only. No shell, no
# package manager, no npm or yarn. It runs as the built-in `nonroot` user
# (uid 65532) and its entrypoint is already `node`, so CMD is just the script.
FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS runner
WORKDIR /app
ENV NODE_ENV="production"
ENV NEXT_TELEMETRY_DISABLED=1

ARG APP_VERSION="dev"
ENV APP_VERSION=$APP_VERSION

COPY --from=prod-deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=build     --chown=65532:65532 /app/.next ./.next
COPY --from=build     --chown=65532:65532 /app/public ./public
COPY --from=build     --chown=65532:65532 /app/server.js ./server.js
COPY --from=build     --chown=65532:65532 /app/next.config.js ./next.config.js
COPY --from=build     --chown=65532:65532 /app/src/server ./src/server
COPY --from=build     --chown=65532:65532 /app/src/axios.js ./src/axios.js
COPY --from=build     --chown=65532:65532 /app/package.json ./package.json

USER nonroot
EXPOSE 8080

CMD [ "server.js" ]
