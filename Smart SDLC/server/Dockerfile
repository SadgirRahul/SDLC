FROM node:20-alpine AS deps
WORKDIR /app

COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# python3: syntax-checks generated Python tests. npm (in the base image) runs the dependency audit.
RUN apk add --no-cache python3 && ln -sf python3 /usr/bin/python \
  && addgroup -S app && adduser -S app -G app \
  && mkdir -p /work && chown app:app /work

COPY --from=deps --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app server/src ./src
COPY --chown=app:app server/package*.json ./

EXPOSE 5000
USER app

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "src/app.js"]
