/**
 * Banco de dados — trilha de auditoria (B6) e registro de assinaturas.
 *
 * SQLite local (better-sqlite3). A tabela é SÓ DE ACRÉSCIMO: a API não
 * expõe UPDATE nem DELETE sobre ela, e o arquivo vive fora do
 * diretório servido. O que é registrado: metadados da operação
 * (quando, o quê, hash do arquivo, nome do signatário informado,
 * resultado da verificação). O que NUNCA é registrado: conteúdo do
 * PDF, chave privada, senha do .p12, IP completo (só o /24 mascarado).
 *
 * Sem dado pessoal além do nome do signatário informado pelo próprio
 * usuário no ato da assinatura — dado necessário à função do produto
 * (identificar quem assinou), com exclusão mediante pedido (ver
 * SECURITY.md / LGPD).
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';

export type AuditAction = 'sign' | 'sign_demo' | 'verify' | 'certificate_demo';

export interface AuditEntry {
  id: string;
  createdAt: string;
  action: AuditAction;
  fileName: string | null;
  fileSha256: string | null;
  signerName: string | null;
  reason: string | null;
  location: string | null;
  result: string;
  detail: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  action TEXT NOT NULL,
  file_name TEXT,
  file_sha256 TEXT,
  signer_name TEXT,
  reason TEXT,
  location TEXT,
  result TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_log (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log (action);
`;

export class AuditStore {
  private db: Database.Database;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.db = new Database(join(dataDir, 'pdf-assina.sqlite'));
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA);
  }

  insert(entry: Omit<AuditEntry, 'id' | 'createdAt'>): AuditEntry {
    const full: AuditEntry = {
      ...entry,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    const stmt = this.db.prepare(
      `INSERT INTO audit_log
        (id, created_at, action, file_name, file_sha256, signer_name, reason, location, result, detail)
       VALUES (@id, @createdAt, @action, @fileName, @fileSha256, @signerName, @reason, @location, @result, @detail)`,
    );
    stmt.run(full);
    return full;
  }

  list(limit: number, offset: number): AuditEntry[] {
    const stmt = this.db.prepare(
      `SELECT id, created_at AS createdAt, action, file_name AS fileName,
              file_sha256 AS fileSha256, signer_name AS signerName,
              reason, location, result, detail
         FROM audit_log ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
    );
    return stmt.all(limit, offset) as AuditEntry[];
  }

  count(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM audit_log').get() as { n: number };
    return row.n;
  }

  close(): void {
    this.db.close();
  }
}

export function databaseExists(dataDir: string): boolean {
  return existsSync(join(dataDir, 'pdf-assina.sqlite'));
}
