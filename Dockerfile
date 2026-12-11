FROM node:22-slim AS builder

WORKDIR /app

# Install dependencies with legacy-peer-deps (required for React 19 peer resolution)
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Copy source files
COPY . .

# Build Vite frontend → dist/ and bundle server.ts → server.js
RUN npm run build

# Production runner image
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

# Install only production dependencies
COPY package*.json ./
RUN npm install --omit=dev --legacy-peer-deps

# Copy built frontend, pre-compiled server, public assets, and server_data/permissions
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.js ./server.js
COPY --from=builder /app/public ./public
COPY --from=builder /app/server_data ./server_data
COPY --from=builder /app/data/cdz_permissions.json ./data/cdz_permissions.json

# Ensure runtime writable directories belong to non-root node user
RUN mkdir -p /app/data /app/server_data && chown -R node:node /app/data /app/server_data

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--max-old-space-size=320", "server.js"]
