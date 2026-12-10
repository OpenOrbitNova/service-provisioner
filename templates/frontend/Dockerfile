FROM --platform=$BUILDPLATFORM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

COPY . ./

ARG ENV_FILE=__CONTAINER_NAME__-uat.env
ARG VITE_API_BASE_URL

RUN if [ -f "$ENV_FILE" ]; then cp "$ENV_FILE" .env; fi && \
    if [ -n "$VITE_API_BASE_URL" ]; then \
      grep -v '^VITE_API_BASE_URL=' .env 2>/dev/null > .env.tmp || true; \
      printf 'VITE_API_BASE_URL=%s\n' "$VITE_API_BASE_URL" >> .env.tmp; \
      mv .env.tmp .env; \
    fi && \
    npm run build

FROM nginx:alpine
RUN apk add --no-cache curl
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 80;\n  server_name _;\n  root /usr/share/nginx/html;\n  index index.html;\n  location = /health {\n    access_log off;\n    default_type application/json;\n    return 200 '\''{"status":"ok"}'\'';\n  }\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
