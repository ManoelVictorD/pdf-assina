/**
 * Configuração da aplicação.
 *
 * Tudo tem valor padrão seguro; variável de ambiente só ajusta o que é
 * operacional (porta, host, diretório de dados). Não existe segredo aqui:
 * a API não guarda chave privada de ninguém — a chave (.p12) chega por
 * requisição, é usada em memória e descartada. Fail-closed: valor
 * inválido derruba o boot em vez de subir com padrão inseguro.
 */
import { z } from 'zod';

const EnvSchema = z.object({
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000), // 0 = porta efêmera (testes)
  DATA_DIR: z.string().min(1).default('data'),
  /** Tamanho máximo do PDF aceito (bytes). Padrão 10 MB. */
  MAX_PDF_BYTES: z.coerce.number().int().positive().max(100 * 1024 * 1024).default(10 * 1024 * 1024),
  /** Tamanho máximo do .p12 aceito (bytes). Padrão 1 MB. */
  MAX_P12_BYTES: z.coerce.number().int().positive().max(10 * 1024 * 1024).default(1024 * 1024),
  /** Timeout por requisição (ms). Padrão 30 s. */
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().max(300_000).default(30_000),
  /** Assinaturas por minuto por IP. Padrão 20. */
  RATE_LIMIT_SIGN_PER_MIN: z.coerce.number().int().positive().max(100_000).default(20),
  /** Verificações por minuto por IP. Padrão 60. */
  RATE_LIMIT_VERIFY_PER_MIN: z.coerce.number().int().positive().max(100_000).default(60),
  /** Requisições gerais por minuto por IP. Padrão 300. */
  RATE_LIMIT_GLOBAL_PER_MIN: z.coerce.number().int().positive().max(100_000).default(300),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

export type AppConfig = z.infer<typeof EnvSchema>;

export function loadConfig(env: Record<string, string | number | undefined>): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    // Fail-closed: configuração inválida não sobe com padrão inseguro.
    throw new Error(
      `Configuração inválida: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  return parsed.data;
}
