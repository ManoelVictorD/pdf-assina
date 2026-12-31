/**
 * Aplicação Fastify — montagem.
 *
 * Camadas aplicadas aqui (baseline): security headers via @fastify/helmet
 * com CSP restritiva SEM 'unsafe-inline' (A7 — o painel não usa script
 * nem estilo inline); rate limiting global (B8); limite de payload e
 * timeout (A20); multipart com limite por arquivo (B11); request-id em
 * toda resposta; logs sem dado sensível (A11 — o logger nunca recebe
 * body, campo de formulário ou senha).
 */
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import staticPlugin from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { AppConfig } from './config.js';
import { AuditStore } from './db.js';
import { registerApiRoutes } from './routes/api.js';

export interface BuiltApp {
  app: FastifyInstance;
  audit: AuditStore;
}

export async function buildApp(config: AppConfig): Promise<BuiltApp> {
  const audit = new AuditStore(config.DATA_DIR);
  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024, // 1 MB para JSON; arquivos vão pelo multipart.
    connectionTimeout: config.REQUEST_TIMEOUT_MS,
    keepAliveTimeout: 5000,
    trustProxy: false,
  });

  // Validação com o AJV nativo do Fastify sobre os JSON Schemas das
  // rotas; a validação de negócio (campos do multipart) é Zod manual
  // nas rotas — o compilador do fastify-type-provider-zod quebra com
  // schemas JSON comuns (ex.: body multipart), por isso não é usado.
  // Origin/Host (A55, 14/12): site qualquer não dispara POST para o
  // localhost (CSRF cross-site) nem DNS rebinding passa. Host precisa
  // ser loopback ou o HOST configurado; Origin presente precisa ser a
  // própria origem (mesmo host:porta do Host da requisição).
  app.addHook('onRequest', async (request, reply) => {
    const hostHeader = request.headers.host ?? '';
    const host = hostHeader.startsWith('[')
      ? hostHeader.slice(0, hostHeader.indexOf(']') + 1)
      : (hostHeader.split(':')[0] ?? '');
    const loopback = host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
    const hostOk = loopback || (config.HOST !== '0.0.0.0' && config.HOST !== '::' && host === config.HOST);
    if (!hostOk) {
      return reply.status(403).send({ error: { code: 'HOST_NAO_PERMITIDO', message: 'Host não permitido.' } });
    }
    const origin = request.headers.origin;
    if (origin !== undefined) {
      let originOk: boolean;
      try {
        const url = new URL(origin);
        originOk = url.host === hostHeader && (url.protocol === 'http:' || url.protocol === 'https:');
      } catch {
        originOk = false;
      }
      if (!originOk) {
        return reply.status(403).send({ error: { code: 'ORIGEM_NAO_PERMITIDA', message: 'Origem não permitida.' } });
      }
    }
    return undefined;
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
  });

  await app.register(rateLimit, {
    global: true,
    max: config.RATE_LIMIT_GLOBAL_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
    // Sem errorResponseBuilder customizado: o padrão do plugin devolve
    // um Error com statusCode 429, que o nosso error handler mapeia
    // para o corpo genérico LIMITE_EXCEDIDO. Um builder customizado
    // que devolve objeto comum quebra esse caminho (vira 500).
  });

  await app.register(multipart, {
    limits: {
      fileSize: config.MAX_PDF_BYTES,
      files: 2,
      fields: 10,
    },
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'pdf-assina — API de assinatura de PDF',
        description:
          'API mínima de assinatura de PDF auto-hospedada (PAdES básica). Assina com o certificado (.p12) do usuário, verifica assinaturas e registra tudo em trilha de auditoria. Sem conta, sem nuvem, sem custo.',
        version: '1.0.0',
        license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
      },
      servers: [{ url: 'http://127.0.0.1:3000', description: 'Local (padrão do docker-compose)' }],
      tags: [
        { name: 'assinatura', description: 'Assinar e verificar PDFs' },
        { name: 'demo', description: 'Demonstração sem certificado próprio' },
        { name: 'auditoria', description: 'Trilha de auditoria (só metadados)' },
      ],
    },
    // Sem transform: os schemas das rotas já são JSON Schema puros.
  });
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
  });

  // Painel de demonstração (arquivos estáticos, sem dependência externa).
  const here = dirname(fileURLToPath(import.meta.url));
  await app.register(staticPlugin, {
    root: join(here, 'panel'),
    prefix: '/',
    index: ['index.html'],
    setHeaders: (reply) => {
      // O painel nunca é cacheado com dado de usuário — é estático.
      // @fastify/static 11 entrega FastifyReply aqui (sem setHeader).
      reply.header('Cache-Control', 'no-store');
    },
  });

  await registerApiRoutes(app, { audit, config });

  // Fecha o banco junto com o servidor.
  app.addHook('onClose', (_instance, done) => {
    audit.close();
    done();
  });

  return { app, audit };
}
