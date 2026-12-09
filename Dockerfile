# pdf-assina — imagem de produção.
#
# Multi-stage: compila em Node 24 (alpine, tag exata verificada no
# Docker Hub) e roda só com o necessário, como usuário não-root.
# Nenhum segredo vai para a imagem: a API não usa chave privada de
# ninguém — o .p12 chega por requisição, é usado em memória e descartado.
FROM node:24.22.3-alpine AS build

WORKDIR /app
# Ferramentas de build nativo (better-sqlite3) — só nesta etapa.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

FROM node:24.22.3-alpine AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force
COPY --from=build /app/dist ./dist

# better-sqlite3 compilado na etapa de build, junto com o resto.
COPY --from=build /app/node_modules ./node_modules

RUN mkdir -p /app/data \
    && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "dist/server.js"]
