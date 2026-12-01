# workerd requires glibc; use the same Debian base for build and runtime.
FROM node:22-bookworm-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_IDENTITY_API_URL=http://localhost:4001
ARG NEXT_PUBLIC_MEDIA_API_URL=http://localhost:4002
ARG NEXT_PUBLIC_REALTIME_URL=http://localhost:4003
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_IDENTITY_API_URL=$NEXT_PUBLIC_IDENTITY_API_URL
ENV NEXT_PUBLIC_MEDIA_API_URL=$NEXT_PUBLIC_MEDIA_API_URL
ENV NEXT_PUBLIC_REALTIME_URL=$NEXT_PUBLIC_REALTIME_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
ENV WRANGLER_SEND_METRICS=false
WORKDIR /app
RUN chown node:node /app
# Wrangler and Miniflare create runtime caches alongside the generated files.
COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["./node_modules/.bin/wrangler", "dev", "--config", "dist/server/wrangler.json", "--ip", "0.0.0.0", "--port", "3000"]
