/**
 * Validação de entrada (A9 / B9): toda entrada externa passa por Zod
 * ANTES de ser usada. Nada que o cliente afirma é aceito sem checar.
 */
import { z } from 'zod';

/** Caracteres de controle (U+0000–U+001F, U+007F) não são aceitos em texto livre. */
function hasControlChars(v: string): boolean {
  for (const ch of v) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}


/** Nome do signatário — texto curto, sem caracteres de controle. */
export const signerNameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome do signatário.')
  .max(200, 'Nome do signatário muito longo (máx. 200 caracteres).')
  .refine((v) => !hasControlChars(v), 'Nome com caracteres de controle.');

export const reasonSchema = z
  .string()
  .trim()
  .max(200, 'Motivo muito longo (máx. 200 caracteres).')
  .refine((v) => !hasControlChars(v), 'Motivo com caracteres de controle.')
  .default('');

export const locationSchema = z
  .string()
  .trim()
  .max(200, 'Local muito longo (máx. 200 caracteres).')
  .refine((v) => !hasControlChars(v), 'Local com caracteres de controle.')
  .default('');

export const contactInfoSchema = z
  .string()
  .trim()
  .max(200, 'Contato muito longo (máx. 200 caracteres).')
  .refine((v) => !hasControlChars(v), 'Contato com caracteres de controle.')
  .default('');

/** Senha do .p12 — até 200 caracteres; nunca vai para log nem para o banco. */
export const passphraseSchema = z
  .string()
  .max(200, 'Senha do certificado muito longa (máx. 200 caracteres).')
  .default('');

export const signFormSchema = z.object({
  name: signerNameSchema,
  reason: reasonSchema,
  location: locationSchema,
  contactInfo: contactInfoSchema,
  passphrase: passphraseSchema,
});

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export type SignForm = z.infer<typeof signFormSchema>;

/** Nome de arquivo seguro para o download: sem path traversal (B11). */
export function safeDownloadName(fileName: string): string {
  const base = fileName
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.pdf$/i, '')
    .replace(/[^A-Za-z0-9À-ÿ._-]+/g, '_')
    .slice(0, 80);
  return `${base && base.length > 0 ? base : 'documento'}-assinado.pdf`;
}
