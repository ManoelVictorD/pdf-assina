/**
 * Serviços da API: geração do PDF de demonstração e registro de auditoria.
 */
import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AuditEntry, AuditStore } from '../db.js';

export function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Gera um PDF de exemplo ("Contrato de prestação de serviços — DEMONSTRAÇÃO")
 * para o fluxo de demonstração de ponta a ponta. O documento é gerado
 * localmente, sem dado real.
 */
export async function generateSamplePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle('Contrato de demonstração — pdf-assina');
  doc.setAuthor('pdf-assina');
  doc.setCreator('pdf-assina');
  doc.setProducer('pdf-assina');
  doc.setSubject('Documento de demonstracao — sem valor juridico');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  const { width } = page.getSize();
  const dark = rgb(0.03, 0.12, 0.19); // #081F30
  const steel = rgb(0.06, 0.24, 0.36); // #0F3D5C
  const muted = rgb(0.35, 0.42, 0.48);

  page.drawRectangle({ x: 0, y: 792, width, height: 50, color: steel });
  page.drawText('pdf-assina', {
    x: 48, y: 810, size: 18, font: bold, color: rgb(1, 1, 1),
  });
  page.drawText('Documento de demonstração — sem valor jurídico', {
    x: 48, y: 796, size: 9, font, color: rgb(0.49, 0.83, 0.99),
  });
  page.drawText('CONTRATO DE PRESTAÇÃO DE SERVIÇOS', {
    x: 48, y: 748, size: 15, font: bold, color: dark,
  });
  const lines = [
    'Este é um documento gerado automaticamente pelo pdf-assina para',
    'demonstrar o fluxo de assinatura de PDF. Ele não representa um',
    'contrato real, não cria obrigação entre partes e não tem valor',
    'jurídico. Use-o apenas para testar a assinatura e a verificação.',
    '',
    'Cláusula 1 — O objeto deste documento é exclusivamente a',
    'demonstração da assinatura digital PAdES básica.',
    '',
    'Cláusula 2 — A assinatura aplicada aqui usa um certificado de',
    'demonstração autoassinado, gerado na hora, sem cadeia de confiança.',
    '',
    'Cláusula 3 — Para assinar um documento real, use o seu próprio',
    'certificado digital (.p12) emitido por uma autoridade certificadora.',
    '',
    'Assinado digitalmente via pdf-assina — API mínima de assinatura de PDF.',
  ];
  let y = 712;
  for (const line of lines) {
    page.drawText(line, { x: 48, y, size: 11, font, color: dark });
    y -= 18;
  }
  page.drawText(`Gerado em ${new Date().toISOString()}`, {
    x: 48, y: 120, size: 9, font, color: muted,
  });
  page.drawText('pdf-assina — demonstração', { x: 48, y: 104, size: 9, font, color: muted });
  return Buffer.from(await doc.save());
}

export function recordAudit(
  store: AuditStore,
  entry: Omit<AuditEntry, 'id' | 'createdAt'>,
): AuditEntry {
  return store.insert(entry);
}
