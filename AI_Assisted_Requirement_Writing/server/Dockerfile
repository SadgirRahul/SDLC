FROM node:20-alpine AS deps
WORKDIR /app

COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

RUN addgroup -S app && adduser -S app -G app

COPY --from=deps --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app server/src ./src
COPY --chown=app:app server/package*.json ./

EXPOSE 5000
USER app

CMD ["node", "src/app.js"]