import { systemConfig } from '../config/systemConfig';
import { AppError } from './http';

/** Lists entry names from a ZIP central directory without decompressing anything. */
function zipEntries(b: Buffer): string[] {
  let end = -1;
  for (let i = b.length - 22; i >= 0 && i >= b.length - 65557; i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) return [];
  const names: string[] = [];
  let p = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0 && p + 46 <= b.length && b.readUInt32LE(p) === 0x02014b50; n--) {
    const len = b.readUInt16LE(p + 28);
    names.push(b.toString('utf8', p + 46, p + 46 + len));
    p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return names;
}

export function sniff(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 22 && b.readUInt32LE(0) === 0x04034b50) {
    const e = zipEntries(b);
    if (e.includes('[Content_Types].xml') && e.includes('word/document.xml'))
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return null;
}

/** Content signature AND extension must agree. The client's Content-Type is never trusted. */
export function validateFile(name: string, data: Buffer): { name: string; mime: string } {
  const clean = name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(-200);
  if (!clean || !data.length) throw new AppError(400, 'EMPTY_FILE', 'The file is empty or has no name.');
  const mime = sniff(data);
  const ext = clean.split('.').pop()!.toLowerCase();
  if (!mime || !systemConfig.allowedTypes[mime]?.includes(ext))
    throw new AppError(415, 'UNSUPPORTED_TYPE', 'Only real PDF, PNG, JPG and DOCX files are allowed.');
  return { name: clean, mime };
}
