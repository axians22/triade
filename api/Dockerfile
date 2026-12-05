# Tríade API (NestJS) and its migrations. Build context: api/
#   docker build -t triade-api ./api

# --- build: every dependency, the Prisma client and the compiled app. The compose `migrate` service runs this stage
# (it has the Prisma CLI) to apply the migrations and the seed before the API starts.
FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

# --- runtime: production dependencies only, non-root. NODE_ENV=production is refused by the API (the panel has no
# sign-in, ADR 0029), so the image runs only where it is deliberately overridden, as docker-compose.yaml does.
FROM node:24.22.1-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3340 \
    VIDEOS_DIR=/data/videos \
    FACTORY_KEYS_FILE=/data/factory/keys.json
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
# The videos volume (shared with the factory) and the stock-footage keys file the factory reads; owned by the
# node user (uid 1000, the same uid as the factory), so a fresh named volume starts writable.
RUN mkdir -p /data/videos /data/factory && chown -R node:node /data
USER node
EXPOSE 3340
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3340)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
