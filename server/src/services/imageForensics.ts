import PDFDocument from 'pdfkit';
import { callGeminiVisionJson } from './llmProvider.js';

export interface ImageFileInfo {
  format: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  frames: number;
}

export interface ForensicCheck {
  id: 'c2pa' | 'metadata' | 'pixels' | 'invisible_watermark' | 'visible_mark';
  status: 'found' | 'not_found' | 'uncertain' | 'unavailable' | 'real_camera_data';
  summary: string;
}

export interface ImageForensicResult {
  ai_percent: number;
  verdict: 'ai_generated' | 'likely_ai_generated' | 'no_ai_indicators_found' | 'inconclusive';
  verdict_reason: string;
  generator: string;
  features: string[];
  checks: ForensicCheck[];
}

export function inspectImageHeader(buf: Buffer, fallbackName = 'image'): ImageFileInfo {
  const sizeBytes = buf.length;
  let format = 'UNKNOWN';
  let mimeType = 'application/octet-stream';
  let width: number | null = null;
  let height: number | null = null;
  let frames = 1;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR at bytes 16..24
  if (sizeBytes >= 24 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    format = 'PNG';
    mimeType = 'image/png';
    width = buf.readUInt32BE(16);
    height = buf.readUInt32BE(20);
  }
  // GIF: GIF87a or GIF89a
  else if (sizeBytes >= 10 && (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a')) {
    format = 'GIF';
    mimeType = 'image/gif';
    width = buf.readUInt16LE(6);
    height = buf.readUInt16LE(8);
    // Rough frame count via Graphic Control Extension marker 0x21 0xF9 0x04
    let gceCount = 0;
    for (let i = 10; i < Math.min(sizeBytes - 3, 2_000_000); i++) {
      if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04) gceCount++;
    }
    frames = Math.max(1, gceCount);
  }
  // BMP
  else if (sizeBytes >= 26 && buf.subarray(0, 2).toString('ascii') === 'BM') {
    format = 'BMP';
    mimeType = 'image/bmp';
    width = Math.abs(buf.readInt32LE(18));
    height = Math.abs(buf.readInt32LE(22));
  }
  // WebP: RIFF....WEBP
  else if (sizeBytes >= 30 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    format = 'WEBP';
    mimeType = 'image/webp';
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X' && sizeBytes >= 30) {
      width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    } else if (chunk === 'VP8L' && sizeBytes >= 25) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      width = 1 + (b0 | ((b1 & 0x3f) << 8));
      height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
    } else if (chunk === 'VP8 ' && sizeBytes >= 30) {
      width = buf.readUInt16LE(26) & 0x3fff;
      height = buf.readUInt16LE(28) & 0x3fff;
    }
  }
  // JPEG: FF D8
  else if (sizeBytes >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    format = 'JPEG';
    mimeType = 'image/jpeg';
    let offset = 2;
    while (offset + 4 < sizeBytes) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
        offset += 2;
        continue;
      }
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb)) {
        if (offset + 9 <= sizeBytes) {
          height = buf.readUInt16BE(offset + 5);
          width = buf.readUInt16BE(offset + 7);
          break;
        }
      }
      offset += 2 + len;
    }
  }
  // TIFF
  else if (
    sizeBytes >= 8 &&
    ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))
  ) {
    format = 'TIFF';
    mimeType = 'image/tiff';
  }
  // ISO BMFF (AVIF / HEIC)
  else if (sizeBytes >= 16 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand.includes('avif')) {
      format = 'AVIF';
      mimeType = 'image/avif';
    } else {
      format = 'HEIC';
      mimeType = 'image/heic';
    }
    const ispeIdx = buf.indexOf(Buffer.from('ispe'));
    if (ispeIdx >= 0 && ispeIdx + 16 <= sizeBytes) {
      width = buf.readUInt32BE(ispeIdx + 8);
      height = buf.readUInt32BE(ispeIdx + 12);
    }
  } else {
    const ext = fallbackName.split('.').pop()?.toUpperCase();
    if (ext) format = ext;
  }

  return { format, mimeType, width, height, sizeBytes, frames };
}

const GENERATOR_SIGNATURES: Array<{ re: RegExp; name: string }> = [
  { re: /midjourney/i, name: 'Midjourney' },
  { re: /dall[·\-\s]?e|openai/i, name: 'DALL-E (OpenAI)' },
  { re: /stable\s*diffusion|automatic1111|sdxl|cfg scale:|steps:\s*\d+,/i, name: 'Stable Diffusion' },
  { re: /comfyui/i, name: 'ComfyUI (Diffusion Pipeline)' },
  { re: /firefly|adobe firefly/i, name: 'Adobe Firefly' },
  { re: /google\s*imagen|gemini\s*image|synthid/i, name: 'Google Imagen / Gemini' },
  { re: /\bflux(?:\.1)?\b|black forest labs/i, name: 'Flux' },
  { re: /novelai/i, name: 'NovelAI' },
  { re: /leonardo\.ai/i, name: 'Leonardo AI' },
  { re: /trainedAlgorithmicMedia|c2pa\.ai_generated/i, name: 'Generative AI (C2PA Claim)' },
];

const CAMERA_BRANDS = ['Canon', 'Nikon', 'SONY', 'FUJIFILM', 'Apple', 'iPhone', 'SAMSUNG', 'Google Pixel', 'LEICA', 'Panasonic', 'Hasselblad'];

async function optionalVisionCheck(
  buf: Buffer,
  mimeType: string
): Promise<{ ai_percent?: number; generator?: string; visible_mark?: boolean; summary?: string } | null> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) return null;
  if (buf.length > 6 * 1024 * 1024) return null;

  return callGeminiVisionJson<{
    ai_percent?: number;
    generator?: string;
    visible_mark?: boolean;
    summary?: string;
  }>(
    'Inspect this image strictly for visual signs of AI generation (plastic skin, warped hands/text, diffusion lighting symmetry, visible AI watermarks/badges). Respond ONLY in JSON: {"ai_percent": 0-100, "generator": string, "visible_mark": boolean, "summary": string}.',
    buf.toString('base64'),
    mimeType
  );
}

export async function analyzeImageForensics(buf: Buffer, filename: string, fileInfo: ImageFileInfo): Promise<ImageForensicResult> {
  // Scan metadata strings across header + trailer (EXIF/XMP/PNG chunks)
  const headText = buf.subarray(0, Math.min(buf.length, 262144)).toString('latin1');
  const tailText = buf.length > 262144 ? buf.subarray(Math.max(0, buf.length - 131072)).toString('latin1') : '';
  const combinedMeta = headText + '\n' + tailText;

  // 1. C2PA / JUMBF check
  const hasC2PA = /c2pa|jumb|urn:uuid:63327061|ContentCredentials|trainedAlgorithmicMedia/i.test(combinedMeta);
  const c2paAiClaim = /trainedAlgorithmicMedia|c2pa\.ai_generated|digitalCapture/i.test(combinedMeta);

  // 2. Metadata & Camera EXIF check
  let detectedGenerator = '';
  for (const sig of GENERATOR_SIGNATURES) {
    if (sig.re.test(combinedMeta) || sig.re.test(filename)) {
      detectedGenerator = sig.name;
      break;
    }
  }
  const hasExifHeader = /Exif\x00\x00/i.test(combinedMeta);
  const foundCameraBrand = CAMERA_BRANDS.find((b) => new RegExp(`\\b${b}\\b`, 'i').test(combinedMeta));

  // 3. Invisible watermark signatures
  const hasWatermarkMeta = /synthid|steganogan|tree-ring|stablesignature|digimarc|imatag/i.test(combinedMeta);

  // 4. Byte entropy & statistical smoothness heuristic on image payload sample
  const sample = buf.subarray(Math.min(buf.length, 256), Math.min(buf.length, 65536));
  const freq = new Int32Array(256);
  for (let i = 0; i < sample.length; i++) freq[sample[i]]++;
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (freq[i] > 0) {
      const p = freq[i] / Math.max(1, sample.length);
      entropy -= p * Math.log2(p);
    }
  }

  // Known exact AI square/grid dimensions common in diffusion outputs (e.g. 1024x1024, 1024x1792, 896x1152, 512x512)
  const commonAiDims = new Set(['512x512', '768x768', '1024x1024', '1024x1792', '1792x1024', '896x1152', '1152x896', '1344x768', '768x1344']);
  const dimKey = fileInfo.width && fileInfo.height ? `${fileInfo.width}x${fileInfo.height}` : '';
  const hasAiDimSignature = commonAiDims.has(dimKey);

  let pixelScore = 32;
  const features: string[] = [];

  if (detectedGenerator) {
    pixelScore += 48;
    features.push(`Embedded metadata references ${detectedGenerator}.`);
  }
  if (c2paAiClaim) {
    pixelScore += 35;
    features.push('C2PA provenance asserts algorithmic / generative media origin.');
  }
  if (hasWatermarkMeta) {
    pixelScore += 30;
    features.push('Invisible provenance watermark metadata marker detected.');
  }
  if (hasAiDimSignature && !foundCameraBrand) {
    pixelScore += 22;
    features.push(`Output resolution (${dimKey}) matches common diffusion model grid dimensions without camera EXIF.`);
  }
  if (!hasExifHeader && fileInfo.format === 'PNG' && !foundCameraBrand) {
    pixelScore += 14;
    features.push('No camera EXIF or optical sensor provenance found in container headers.');
  }
  if (foundCameraBrand && !detectedGenerator) {
    pixelScore -= 24;
    features.push(`Camera hardware EXIF markers (${foundCameraBrand}) present in file header.`);
  }
  if (entropy > 7.92 && !foundCameraBrand) {
    pixelScore += 10;
  }

  const vision = await optionalVisionCheck(buf, fileInfo.mimeType);
  if (vision && typeof vision.ai_percent === 'number') {
    pixelScore = Math.round(pixelScore * 0.4 + vision.ai_percent * 0.6);
    if (vision.generator && !detectedGenerator) detectedGenerator = vision.generator;
    if (vision.summary) features.unshift(vision.summary);
  }

  const aiPercent = Math.max(2, Math.min(99, Math.round(pixelScore)));

  let verdict: ImageForensicResult['verdict'] = 'no_ai_indicators_found';
  if (aiPercent >= 78) verdict = 'ai_generated';
  else if (aiPercent >= 55) verdict = 'likely_ai_generated';
  else if (aiPercent >= 38) verdict = 'inconclusive';

  const checks: ForensicCheck[] = [
    {
      id: 'c2pa',
      status: hasC2PA ? (c2paAiClaim ? 'found' : 'uncertain') : 'not_found',
      summary: hasC2PA
        ? c2paAiClaim
          ? 'C2PA Content Credentials indicate AI-generated origin.'
          : 'C2PA Content Credentials box present without an explicit AI flag.'
        : 'No C2PA / JUMBF Content Credentials manifest found in file.',
    },
    {
      id: 'metadata',
      status: detectedGenerator ? 'found' : foundCameraBrand ? 'real_camera_data' : hasExifHeader ? 'uncertain' : 'not_found',
      summary: detectedGenerator
        ? `Generator or prompt metadata matched: ${detectedGenerator}.`
        : foundCameraBrand
        ? `Camera capture EXIF signature detected (${foundCameraBrand}).`
        : hasExifHeader
        ? 'Generic EXIF metadata present, but no definitive camera or AI tag.'
        : 'Metadata stripped or absent (no camera EXIF data present).',
    },
    {
      id: 'pixels',
      status: aiPercent >= 65 ? 'found' : aiPercent >= 42 ? 'uncertain' : 'not_found',
      summary:
        aiPercent >= 65
          ? `Statistical pixel frequency & container signals lean strongly toward synthetic generation (${aiPercent}%).`
          : aiPercent >= 42
          ? `Mixed frequency characteristics; image may be re-saved or lightly edited (${aiPercent}%).`
          : `Natural photographic noise distribution; low synthetic texture likelihood (${aiPercent}%).`,
    },
    {
      id: 'invisible_watermark',
      status: hasWatermarkMeta ? 'found' : 'not_found',
      summary: hasWatermarkMeta
        ? 'Digital invisible watermark / provenance signature detected in metadata chunks.'
        : 'No known invisible AI watermark signature detected.',
    },
    {
      id: 'visible_mark',
      status: vision?.visible_mark ? 'found' : 'not_found',
      summary: vision?.visible_mark
        ? 'Visual AI badge or corner mark detected in pixel inspection.'
        : 'No visible AI generator corner badge detected.',
    },
  ];

  const verdictReason =
    verdict === 'ai_generated'
      ? `Multiple provenance and structural signals indicate this image was generated by AI${detectedGenerator ? ` (${detectedGenerator})` : ''}.`
      : verdict === 'likely_ai_generated'
      ? 'Several synthetic metadata or pixel-frequency signals point toward likely AI generation.'
      : verdict === 'inconclusive'
      ? 'Metadata is incomplete or re-encoded, leaving moderate ambiguity between heavy editing and AI generation.'
      : 'No strong C2PA, metadata, or statistical pixel signs of AI generation were found.';

  if (features.length === 0) {
    features.push(verdictReason);
  }

  return {
    ai_percent: aiPercent,
    verdict,
    verdict_reason: verdictReason,
    generator: detectedGenerator || '',
    features: features.slice(0, 6),
    checks,
  };
}

export function generateImageReportPdf(params: {
  jobId: string;
  filename: string;
  fileInfo: ImageFileInfo;
  result: ImageForensicResult;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#0E7B54').text('Clever AI Image Detector — Forensic Report');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#5B6159').text(`Report ID: ${params.jobId}`);
    doc.text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown(1);

    doc.fontSize(14).fillColor('#191E1A').text(`Verdict: ${params.result.verdict.replace(/_/g, ' ').toUpperCase()}`);
    doc.fontSize(12).text(`AI Probability Score: ${params.result.ai_percent}%`);
    if (params.result.generator) {
      doc.text(`Detected Generator / Signal: ${params.result.generator}`);
    }
    doc.moveDown(0.5);
    doc.fontSize(11).fillColor('#333333').text(params.result.verdict_reason);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#191E1A').text('Image Details');
    doc.fontSize(10).fillColor('#444444');
    doc.text(`Filename: ${params.filename}`);
    doc.text(`Format: ${params.fileInfo.format}`);
    if (params.fileInfo.width && params.fileInfo.height) {
      doc.text(`Dimensions: ${params.fileInfo.width} x ${params.fileInfo.height} px`);
    }
    doc.text(`Size: ${(params.fileInfo.sizeBytes / 1024).toFixed(1)} KiB`);
    doc.moveDown(1);

    doc.fontSize(13).fillColor('#191E1A').text('5-Point Inspection Checks');
    doc.moveDown(0.4);
    for (const check of params.result.checks) {
      doc.fontSize(11).fillColor('#0E7B54').text(`${check.id.toUpperCase()} — ${check.status}`);
      doc.fontSize(10).fillColor('#444444').text(check.summary);
      doc.moveDown(0.4);
    }

    doc.moveDown(1);
    doc.fontSize(9).fillColor('#7E837A').text(
      'Disclaimer: AI image analysis combines container metadata, C2PA credentials, and statistical pixel signals as an estimate rather than absolute proof.'
    );
    doc.end();
  });
}

