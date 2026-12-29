FROM public.ecr.aws/docker/library/node:24-alpine AS base
RUN apk add --no-cache ffmpeg tini
WORKDIR /app
FROM base AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build
FROM base AS final
ENV NODE_ENV=production PORTA=4200 DADOS=/dados WEB=/app/web/dist NODE_OPTIONS="--max-old-space-size=256 --disable-warning=ExperimentalWarning"
COPY package.json ./
COPY servidor ./servidor
COPY --from=web /app/web/dist ./web/dist
RUN chmod -R a+rX /app
USER node
EXPOSE 4200
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:4200/healthz || exit 1
ENTRYPOINT ["/sbin/tini","--"]
CMD ["node","servidor/index.js"]
