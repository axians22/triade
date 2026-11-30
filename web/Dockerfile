# Tríade web panel: the built SPA served by a dependency-free Node server that also proxies /api to the API
# (server/server.mjs). Build context: web/
#   docker build -t triade-web ./web

FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

FROM node:24.22.1-alpine AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    API_URL=http://api:3340 \
    DIST_DIR=/app/dist
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/server.mjs ./server/server.mjs
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/server.mjs"]
