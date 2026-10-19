# ============================================================
# DevFlow — Multi-stage production Dockerfile (per service)
#
# One parameterized image used by all six NestJS services. Select the service
# at build time:
#   docker build --build-arg SERVICE=gateway -t devflow-gateway .
#   docker build --build-arg SERVICE=auth-service -t devflow-auth .
#   (also: project-service, pipeline-service, ai-service, notification-service)
#
# Nx + webpack build each app to dist/apps/<service>/ with its own trimmed
# package.json (generatePackageJson: true), so the runtime stage installs only
# that service's production dependencies.
# ============================================================

# ---- Stage 1: build the whole workspace with Nx ----
FROM node:20-alpine AS builder

WORKDIR /workspace

# Install all workspace dependencies.
# Prefer `npm ci` for reproducible installs against the committed lockfile.
# Fall back to `npm install` only if the lockfile is briefly out of sync, so a
# minor drift doesn't block the image build. Keep the lockfile in sync by
# running `npm install` and committing package-lock.json.
COPY package.json package-lock.json ./
RUN npm ci || (echo "npm ci failed (lockfile drift) — falling back to npm install" && npm install)

# Copy the rest of the monorepo and build the requested service.
COPY . .

ARG SERVICE
RUN test -n "$SERVICE" || (echo "ERROR: --build-arg SERVICE=<name> is required" && exit 1)
# The build target's production inputs are defined in nx.json (namedInputs);
# webpack already emits optimized output. No separate --configuration needed.
RUN npx nx build "$SERVICE" --skip-nx-cache

# ---- Stage 2: slim runtime image ----
FROM node:20-alpine AS runner

# Run as the built-in non-root user provided by the node image.
ENV NODE_ENV=production
WORKDIR /app

ARG SERVICE
ENV SERVICE_NAME=${SERVICE}

# Copy only the built service output (code + its trimmed package.json/lockfile).
COPY --from=builder /workspace/dist/apps/${SERVICE}/ ./

# Install production dependencies only.
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

USER node

# The HTTP port each service binds to is provided via environment variables
# at runtime (e.g. GATEWAY_PORT). Document a sensible default for tooling.
EXPOSE 3000

CMD ["node", "main.js"]
