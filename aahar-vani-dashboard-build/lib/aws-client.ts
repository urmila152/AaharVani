/**
 * AaharVani — AWS API client layer
 *
 * Talks to three Lambda-backed endpoints:
 *   POST /api/voice-query     Transcribe → Strands Agent → Polly
 *   POST /api/verify-receipt  Rekognition receipt OCR + quota comparison
 *   POST /api/log-grievance   Lambda → DynamoDB (SHA-256 audit hash, KMS-encrypted)
 *
 * Demo safety net:
 *   • NEXT_PUBLIC_USE_MOCK !== 'false'  → never touches the network (default).
 *   • Real mode, but a call times out / errors / returns junk → that call
 *     silently falls back to local mock data. The UI never crashes.
 *
 * NOTE: NEXT_PUBLIC_* variables must be read as literal `process.env.NAME`
 * expressions, otherwise Next.js will not inline them into the browser bundle.
 */

// ───────────────────────── Config ─────────────────────────

/** Mock is ON unless NEXT_PUBLIC_USE_MOCK is exactly the string "false". */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK !== 'false'

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '')

const ENDPOINTS = {
  voiceQuery:
    process.env.NEXT_PUBLIC_VOICE_QUERY_URL || (API_BASE ? `${API_BASE}/api/voice-query` : ''),
  verifyReceipt:
    process.env.NEXT_PUBLIC_VERIFY_RECEIPT_URL || (API_BASE ? `${API_BASE}/api/verify-receipt` : ''),
  logGrievance:
    process.env.NEXT_PUBLIC_LOG_GRIEVANCE_URL || (API_BASE ? `${API_BASE}/api/log-grievance` : ''),
} as const

const API_KEY = process.env.NEXT_PUBLIC_API_KEY ?? ''
const TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_API_TIMEOUT_MS) || 6000

// ───────────────────────── Demo constants ─────────────────────────

export const DEMO_BENEFICIARY = {
  name: 'Ramesh Kumar',
  rationCard: 'RC-0924-UP-2026',
  category: 'NFSA - PHH',
  shop: 'Shopkeeper #402 - Rampur, Varanasi',
} as const

export const RICE_QUOTA_KG = 15
/** Official price for the full monthly rice quota (₹3/kg × 15 kg). */
export const RICE_QUOTA_PRICE_INR = 45

/**
 * Fixed hash shown in mock mode so the demo video is deterministic.
 * Heads-up: this value is the SHA-256 of an EMPTY string — swap it for a
 * hash of a real record if you don't want it to look "too famous".
 */
export const MOCK_AUDIT_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

export const MOCK_ANSWERS: Record<string, string> = {
  'hi-IN': 'आपका इस महीने का राशन कोटा: 15 किलो चावल, 10 किलो गेहूँ और 1 किलो चीनी।',
  'ta-IN': 'இந்த மாதத்திற்கான உங்கள் ரேஷன் ஒதுக்கீடு 15 கிலோ அரிசி, 10 கிலோ கோதுமை மற்றும் 1 கிலோ சர்க்கரை.',
  'bn-IN': 'এই মাসে আপনার রেশন কোটা: ১৫ কেজি চাল, ১০ কেজি গম এবং ১ কেজি চিনি।',
  'mr-IN': 'या महिन्याचे तुमचे रेशन: १५ किलो तांदूळ, १० किलो गहू आणि १ किलो साखर.',
  'en-IN': 'Your ration quota this month is 15 kg rice, 10 kg wheat, and 1 kg sugar.',
}

const MOCK_QUESTIONS: Record<string, string> = {
  'hi-IN': 'मेरा इस महीने का राशन कोटा कितना है?',
  'ta-IN': 'இந்த மாதம் எனக்கு எவ்வளவு ரேஷன் கிடைக்கும்?',
  'bn-IN': 'এই মাসে আমি কতটা রেশন পাব?',
  'mr-IN': 'या महिन्यात मला किती रेशन मिळेल?',
  'en-IN': 'What is my ration quota this month?',
}

// ───────────────────────── Types ─────────────────────────

export type DataSource = 'aws' | 'mock'
export type SampleReceipt = 'discrepancy' | 'matching'

export interface ApiResult<T> {
  data: T
  /** Where the data actually came from for THIS call. */
  source: DataSource
  /** True when real mode was requested but we served mock data instead. */
  fellBack: boolean
  latencyMs: number
}

export interface VoiceQueryRequest {
  /** BCP-47 tag, e.g. 'hi-IN'. */
  language: string
  /** Typed query (optional). */
  text?: string
  /** Recorded microphone clip (optional). With neither text nor audio, mock mode answers the sample quota question. */
  audio?: Blob
}

export interface VoiceQueryResponse {
  transcript: string
  /** Agent answer in the requested language (Hindi by default). */
  responseText: string
  /** Optional Polly MP3, base64 (no data: prefix). */
  audioBase64?: string
  audioMimeType?: string
}

export interface VerifyReceiptRequest {
  /** Photo of the paper receipt. */
  image?: Blob
  /** Built-in test receipts; sent to the backend as `sample` so it can return a fixture. */
  sample?: SampleReceipt
}

export interface VerifyReceiptResponse {
  status: 'matched' | 'discrepancy'
  riceQuotaKg: number
  riceScannedKg: number
  shortageKg: number
  alertMessage: string | null
}

export interface LogGrievanceRequest {
  beneficiaryName: string
  rationCard: string
  shop: string
  item: 'Rice'
  quotaKg: number
  receivedKg: number
  shortageKg: number
  estimatedValueInr: number
}

export interface LogGrievanceResponse {
  ticketId: string
  /** Lowercase hex SHA-256, WITHOUT the "sha256:" prefix. */
  auditHash: string
  /** ISO-8601. */
  recordedAt: string
}

// ───────────────────────── Helpers ─────────────────────────

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

export const shortageAlert = (kg: number) =>
  `⚠️ Shortage Detected: Rice short by ${Number(kg.toFixed(1))} kg.`

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'))
    reader.readAsDataURL(blob)
  })
}

/** Downscale big phone photos so the JSON body stays well under Lambda/API Gateway payload limits. */
async function compressImage(file: Blob, maxDim = 1600, quality = 0.85): Promise<Blob> {
  try {
    if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return file
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    return out && out.size < file.size ? out : file
  } catch {
    return file
  }
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(API_KEY ? { 'x-api-key': API_KEY } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Core wrapper: real call when configured, mock otherwise, and mock again if the
 * real call fails for ANY reason (timeout, network, CORS, 5xx, malformed JSON).
 */
async function callEndpoint<Res>(opts: {
  name: string
  url: string
  buildBody: () => Promise<unknown>
  parse: (raw: unknown) => Res
  /** `simulateDelay` is true only when mock mode is chosen up front, to mimic latency in demos. */
  mock: (simulateDelay: boolean) => Promise<Res>
}): Promise<ApiResult<Res>> {
  const started = nowMs()
  const done = (data: Res, source: DataSource, fellBack: boolean): ApiResult<Res> => ({
    data,
    source,
    fellBack,
    latencyMs: Math.round(nowMs() - started),
  })

  if (USE_MOCK) return done(await opts.mock(true), 'mock', false)

  if (!opts.url) {
    console.warn(`[aws-client] ${opts.name}: no URL configured — using mock data.`)
    return done(await opts.mock(false), 'mock', true)
  }

  try {
    const raw = await postJson(opts.url, await opts.buildBody())
    return done(opts.parse(raw), 'aws', false)
  } catch (error) {
    console.warn(`[aws-client] ${opts.name} failed (${String(error)}) — falling back to mock data.`)
    return done(await opts.mock(false), 'mock', true)
  }
}

// ───────────────────────── Response parsers ─────────────────────────

function parseVoice(raw: unknown): VoiceQueryResponse {
  if (!isObj(raw) || typeof raw.responseText !== 'string' || !raw.responseText.trim()) {
    throw new Error('Malformed voice-query response')
  }
  return {
    transcript: typeof raw.transcript === 'string' ? raw.transcript : '',
    responseText: raw.responseText,
    audioBase64: typeof raw.audioBase64 === 'string' && raw.audioBase64 ? raw.audioBase64 : undefined,
    audioMimeType: typeof raw.audioMimeType === 'string' ? raw.audioMimeType : 'audio/mpeg',
  }
}

function parseReceipt(raw: unknown): VerifyReceiptResponse {
  if (!isObj(raw) || typeof raw.riceScannedKg !== 'number' || !Number.isFinite(raw.riceScannedKg)) {
    throw new Error('Malformed verify-receipt response')
  }
  const riceQuotaKg = typeof raw.riceQuotaKg === 'number' ? raw.riceQuotaKg : RICE_QUOTA_KG
  const shortageKg = Math.max(0, riceQuotaKg - raw.riceScannedKg)
  return {
    // Derived from the numbers so the UI can never show a badge that contradicts the table.
    status: shortageKg > 0 ? 'discrepancy' : 'matched',
    riceQuotaKg,
    riceScannedKg: raw.riceScannedKg,
    shortageKg,
    alertMessage:
      shortageKg > 0
        ? typeof raw.alertMessage === 'string' && raw.alertMessage
          ? raw.alertMessage
          : shortageAlert(shortageKg)
        : null,
  }
}

function parseGrievance(raw: unknown): LogGrievanceResponse {
  if (!isObj(raw) || typeof raw.ticketId !== 'string' || typeof raw.auditHash !== 'string' || !raw.auditHash) {
    throw new Error('Malformed log-grievance response')
  }
  return {
    ticketId: raw.ticketId,
    auditHash: raw.auditHash.replace(/^sha256:/i, ''),
    recordedAt: typeof raw.recordedAt === 'string' ? raw.recordedAt : new Date().toISOString(),
  }
}

// ───────────────────────── Public API ─────────────────────────

/** POST /api/voice-query */
export function voiceQuery(req: VoiceQueryRequest): Promise<ApiResult<VoiceQueryResponse>> {
  return callEndpoint({
    name: 'voice-query',
    url: ENDPOINTS.voiceQuery,
    buildBody: async () => ({
      language: req.language,
      text: req.text,
      audioBase64: req.audio ? await blobToBase64(req.audio) : undefined,
      audioMimeType: req.audio?.type || undefined,
      rationCard: DEMO_BENEFICIARY.rationCard,
    }),
    parse: parseVoice,
    mock: async (simulateDelay) => {
      if (simulateDelay) await sleep(1300)
      return {
        transcript: req.text ?? MOCK_QUESTIONS[req.language] ?? MOCK_QUESTIONS['hi-IN'],
        responseText: MOCK_ANSWERS[req.language] ?? MOCK_ANSWERS['hi-IN'],
      }
    },
  })
}

/** POST /api/verify-receipt */
export function verifyReceipt(req: VerifyReceiptRequest): Promise<ApiResult<VerifyReceiptResponse>> {
  return callEndpoint({
    name: 'verify-receipt',
    url: ENDPOINTS.verifyReceipt,
    buildBody: async () => {
      const image = req.image ? await compressImage(req.image) : undefined
      return {
        rationCard: DEMO_BENEFICIARY.rationCard,
        sample: req.sample,
        imageBase64: image ? await blobToBase64(image) : undefined,
        imageMimeType: image?.type || undefined,
      }
    },
    parse: parseReceipt,
    mock: async (simulateDelay) => {
      if (simulateDelay) await sleep(1600)
      // Uploaded photos use the discrepancy story in mock mode — that's the demo narrative.
      const riceScannedKg = req.sample === 'matching' ? RICE_QUOTA_KG : 12
      return parseReceipt({ riceScannedKg, riceQuotaKg: RICE_QUOTA_KG })
    },
  })
}

/** POST /api/log-grievance */
export function logGrievance(req: LogGrievanceRequest): Promise<ApiResult<LogGrievanceResponse>> {
  return callEndpoint({
    name: 'log-grievance',
    url: ENDPOINTS.logGrievance,
    buildBody: async () => ({ ...req, clientTimestamp: new Date().toISOString() }),
    parse: parseGrievance,
    mock: async (simulateDelay) => {
      if (simulateDelay) await sleep(500)
      return { ticketId: 'GR-2026-8819', auditHash: MOCK_AUDIT_HASH, recordedAt: new Date().toISOString() }
    },
  })
}