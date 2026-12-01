import AdmZip from 'adm-zip';

export async function parseUploadedDocument(buffer: Buffer, originalName: string): Promise<string> {
  const lower = originalName.toLowerCase();

  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    return buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
  }

  if (lower.endsWith('.docx')) {
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry('word/document.xml');
    if (!entry) throw new Error('Invalid DOCX document (missing word/document.xml).');
    const xml = entry.getData().toString('utf8');
    // Preserve paragraph breaks between </w:p> tags
    const withNewlines = xml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<[^>]+>/g, '');
    return decodeXmlEntities(withNewlines).replace(/\n{3,}/g, '\n\n').trim();
  }

  if (lower.endsWith('.pdf')) {
    const pdfParseMod = await import('pdf-parse');
    const pdfParse = (pdfParseMod as unknown as { default?: (b: Buffer) => Promise<{ text: string }> }).default || (pdfParseMod as unknown as (b: Buffer) => Promise<{ text: string }>);
    const parsed = await pdfParse(buffer);
    return (parsed.text || '').replace(/\r\n/g, '\n').trim();
  }

  if (lower.endsWith('.doc')) {
    // Best-effort printable ASCII/UTF-8 extraction for legacy .doc binaries
    const raw = buffer.toString('latin1');
    const runs = raw.match(/[\x20-\x7E\n\r\t]{8,}/g) || [];
    const cleaned = runs.filter((s) => /[a-zA-Z]{3,}/.test(s)).join('\n');
    if (cleaned.trim()) return cleaned.trim();
    throw new Error('Legacy binary .doc files have limited support; please convert to .docx or .txt.');
  }

  throw new Error('Unsupported document type. Accepted formats: .pdf, .doc, .docx, .txt, .md');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

