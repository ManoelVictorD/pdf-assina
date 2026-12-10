# pdf-assina — imagem de produção.
#
# Multi-stage: compila em Node 24.24.0 (alpine) e roda só com o necessário,
# como usuário não-root. Nenhum segredo vai para a imagem: a API não usa
# chave privada de ninguém — o .p12 chega por requisição, é usado em
# memória e descartado.
#
# A17/Scorecard PinnedDependencies: as duas imagens-base são fixadas por
# DIGEST (não só por tag — tag é mutável e o Scorecard cobra o hash).
# Digest da lista de manifestos de node:24.24.0-alpine, conferido na API
# do Docker Hub (tag 24.24.0-alpine, release de segurança 09/dez/2026):
#   sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4
# O Dependabot (ecossistema docker) propõe PR quando a tag é reconstruída.
FROM node:24.24.0-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build

WORKDIR /app
# Ferramentas de build nativo (better-sqlite3) — só nesta etapa.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

FROM node:24.24.0-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data
WORKDIR /app

COPY package.json package-lock.json ./
# O npm é ferramenta de build: instala as dependências e depois sai da
# imagem final. O npm embutido no Node image traz dependências próprias
# (undici, tar, glob...) com CVEs HIGH/CRITICAL que o Trivy sinaliza —
# e o app roda só com `node`, nunca usa npm em runtime. Remover aqui
# reduz a superfície de ataque. O `apk upgrade` atualiza os pacotes do
# Alpine (ex.: busybox) para as versões com correção.
# Sem `npm ci` aqui: o better-sqlite3 13 nao tem prebuild para Node 26/alpine
# e compila via node-gyp, que exige python3/make/g++ — ausentes nesta etapa.
# As dependencias (ja compiladas na etapa de build, que tem as ferramentas)
# chegam pelo COPY abaixo; o `npm ci` aqui era redundante: o COPY sobrescreve
# ./node_modules com o da etapa de build de qualquer forma.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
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
