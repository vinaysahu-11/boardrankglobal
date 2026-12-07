import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { env } from '../config/env'

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':')
  if (parts.length !== 2) return false
  const [salt, keyHex] = parts
  if (!salt || !keyHex) return false
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(keyHex, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url')
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', env.sessionSecret).update(token).digest('hex')
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'entry'
}

export function calculateBps(amountCents: number, bps: number): number {
  return Number((BigInt(amountCents) * BigInt(bps) + 5000n) / 10000n)
}

const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
])

const ALLOWED_DOC_MIME = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
])

const ALLOWED_CERTIFICATE_TYPES: Record<string, { ext: string; mime: string }> = {
  pdf: { ext: '.pdf', mime: 'application/pdf' },
  png: { ext: '.png', mime: 'image/png' },
  jpg: { ext: '.jpg', mime: 'image/jpeg' },
  webp: { ext: '.webp', mime: 'image/webp' },
}

function detectBinaryMimeFromMagic(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return ALLOWED_CERTIFICATE_TYPES.pdf
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return ALLOWED_CERTIFICATE_TYPES.png
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return ALLOWED_CERTIFICATE_TYPES.jpg
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return ALLOWED_CERTIFICATE_TYPES.webp
  }
  return null
}

function sanitizePreservedFileName(rawName: string, expectedExt: string): string {
  const baseName = path.basename(String(rawName || 'certificate')).trim()
  const extRaw = path.extname(baseName)
  const stem = baseName.slice(0, extRaw ? -extRaw.length : undefined)
  const cleanStem = stem.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 120) || 'certificate'
  const lowerExt = extRaw.toLowerCase()
  const normalizedExt = lowerExt === '.jpeg' ? '.jpeg' : lowerExt === expectedExt ? expectedExt : expectedExt
  return `${cleanStem}${normalizedExt}`
}

function persistUploadBuffer(params: {
  buffer: Buffer
  fileName: string
  mimeType: string
  ext: string
  folder: 'logos' | 'covers' | 'documents'
  maxBytes: number
  preserveCaseName?: boolean
}): { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string } {
  if (params.buffer.length === 0 || params.buffer.length > params.maxBytes) {
    throw new Error(`File size must be between 1 byte and ${Math.floor(params.maxBytes / (1024 * 1024))}MB.`)
  }

  const targetDir = path.join(env.uploadDir, params.folder)
  fs.mkdirSync(targetDir, { recursive: true })
  const safeBase = slugify(path.basename(params.fileName, path.extname(params.fileName)))
  const storedName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBase}${params.ext}`
  const targetPath = path.join(targetDir, storedName)
  fs.writeFileSync(targetPath, params.buffer)

  return {
    relativeUrl: `/uploads/${params.folder}/${storedName}`,
    mimeType: params.mimeType,
    fileSize: params.buffer.length,
    safeFileName: params.preserveCaseName
      ? sanitizePreservedFileName(params.fileName, params.ext)
      : `${safeBase}${params.ext}`,
  }
}

export function saveBinaryUpload(params: {
  buffer: Buffer
  fileName: string
  declaredMime?: string
  folder: 'documents' | 'logos' | 'covers'
  allowPdf?: boolean
  maxBytes?: number
}): { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string } {
  const detected = detectBinaryMimeFromMagic(params.buffer)
  const allowPdf = params.allowPdf ?? params.folder === 'documents'
  const isImage = detected?.mime.startsWith('image/')
  const isPdf = detected?.mime === 'application/pdf'

  if (!detected || (isPdf && !allowPdf) || (!allowPdf && !isImage) || (params.folder === 'documents' && detected.mime === 'image/webp')) {
    throw new Error(
      allowPdf
        ? 'Unsupported or invalid file contents. Only authentic PDF, JPG, JPEG, or PNG files are accepted.'
        : 'Unsupported or invalid image contents. Only authentic PNG, JPG, JPEG, or WEBP images are accepted.',
    )
  }
  const declared = String(params.declaredMime || '').toLowerCase()
  if (
    declared &&
    declared !== 'application/octet-stream' &&
    declared !== detected.mime &&
    !(declared === 'image/jpg' && detected.mime === 'image/jpeg')
  ) {
    throw new Error(`File signature (${detected.mime}) does not match declared file type (${declared}).`)
  }

  return persistUploadBuffer({
    buffer: params.buffer,
    fileName: params.fileName,
    mimeType: detected.mime,
    ext: detected.ext,
    folder: params.folder,
    maxBytes: params.maxBytes ?? 10 * 1024 * 1024,
    preserveCaseName: true,
  })
}

export function saveBase64Upload(params: {
  dataUrl: string
  fileName: string
  folder: 'logos' | 'covers' | 'documents'
  allowPdf?: boolean
  maxBytes?: number
}): { relativeUrl: string; mimeType: string; fileSize: number; safeFileName: string } {
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(params.dataUrl.trim())
  if (!match) {
    throw new Error('Invalid file encoding. Expected base64 data URL.')
  }
  const mimeType = match[1].toLowerCase()
  const base64Body = match[2]
  const allowed = params.allowPdf ? ALLOWED_DOC_MIME : ALLOWED_IMAGE_MIME
  const ext = allowed.get(mimeType)
  if (!ext) {
    throw new Error(`Unsupported file type: ${mimeType}`)
  }

  const buffer = Buffer.from(base64Body, 'base64')
  return persistUploadBuffer({
    buffer,
    fileName: params.fileName,
    mimeType,
    ext,
    folder: params.folder,
    maxBytes: params.maxBytes ?? 5 * 1024 * 1024,
  })
}
