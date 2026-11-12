FROM node:20-alpine AS build
WORKDIR /app

COPY client/package*.json ./
RUN npm ci

COPY client/ ./

ARG VITE_API_URL=/api
ARG VITE_ANALYZE_DEVELOPER_URL=/api/analyze-developer
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_ANALYZE_DEVELOPER_URL=$VITE_ANALYZE_DEVELOPER_URL

RUN npm run build

FROM nginx:1.27-alpine AS runtime

COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1