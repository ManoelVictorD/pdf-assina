/**
 * Bootstrap do servidor. Fail-closed: se a configuração for inválida
 * ou a porta estiver ocupada, o processo morre com mensagem clara —
 * nunca sobe "meio funcionando".
 */
import { loadConfig } from './config.js';
import { buildApp } from './app.js';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const { app } = await buildApp(config);
  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(`pdf-assina ouvindo em http://${config.HOST}:${config.PORT}`);
}

main().catch((error: unknown) => {
  // Sem detalhe interno no stdout em produção — só o motivo do boot.
  const message = error instanceof Error ? error.message : 'erro desconhecido';
  process.stderr.write(`pdf-assina: falha ao iniciar — ${message}\n`);
  process.exit(1);
});
