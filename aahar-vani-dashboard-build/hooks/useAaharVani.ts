'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEMO_BENEFICIARY,
  RICE_QUOTA_KG,
  RICE_QUOTA_PRICE_INR,
  USE_MOCK,
  logGrievance,
  shortageAlert,
  verifyReceipt,
  voiceQuery,
  type DataSource,
  type SampleReceipt,
  type VoiceQueryRequest,
  type VoiceQueryResponse,
} from '@/lib/aws-client'

export type MicState = 'ready' | 'listening' | 'thinking' | 'speaking'
export type ReceiptState = 'idle' | 'scanning' | 'discrepancy' | 'matched'
export type Theme = 'light' | 'dark'

export interface GrievanceTicket {
  ticketId: string
  /** Human-readable timestamp, en-IN. */
  recordedAt: string
  shortageKg: number
  estimatedValueInr: number
  source: DataSource
}

export interface UseAaharVaniOptions {
  /** BCP-47 tag of the selected language, e.g. 'hi-IN'. */
  languageCode: string
  /** When false, answers are shown but not spoken. */
  audioEnabled: boolean
}

const MOCK_LISTEN_MS = 1900
const MAX_RECORD_MS = 7000
const MIN_SPEAK_MS = 3500
const MAX_SPEAK_MS = 20000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const round2 = (n: number) => Math.round(n * 100) / 100

// ───────────── browser helpers (module-level, no React) ─────────────

interface ActiveRecording {
  stop: () => void
  result: Promise<Blob>
}

async function startRecording(maxMs: number): Promise<ActiveRecording> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('Microphone not supported')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data)
  }
  const result = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }))
    }
  })
  const timer = setTimeout(() => {
    if (recorder.state !== 'inactive') recorder.stop()
  }, maxMs)
  recorder.start()
  return {
    stop: () => {
      clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
    },
    result,
  }
}

function speakWithBrowser(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return resolve()
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = lang
    utterance.rate = 0.86
    utterance.onend = () => resolve()
    utterance.onerror = () => resolve()
    window.speechSynthesis.speak(utterance)
  })
}

function playBase64Audio(
  base64: string,
  mime: string,
  audioRef: { current: HTMLAudioElement | null },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio(`data:${mime};base64,${base64}`)
    audioRef.current = audio
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('Audio playback failed'))
    audio.play().catch(reject)
  })
}

// ───────────── the hook ─────────────

export function useAaharVani({ languageCode, audioEnabled }: UseAaharVaniOptions) {
  // Voice
  const [micState, setMicState] = useState<MicState>('ready')
  const [hindiResponseText, setHindiResponseText] = useState('')
  // Receipt
  const [receiptState, setReceiptState] = useState<ReceiptState>('idle')
  const [scannedRiceKg, setScannedRiceKg] = useState(0)
  const [discrepancyAlert, setDiscrepancyAlert] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState<SampleReceipt | null>(null)
  // Grievance
  const [isGrievanceOpen, setIsGrievanceOpen] = useState(false)
  const [auditHash, setAuditHash] = useState('')
  const [grievance, setGrievance] = useState<GrievanceTicket | null>(null)
  const [grievanceBusy, setGrievanceBusy] = useState(false)
  // Shared
  const [theme, setTheme] = useState<Theme>('dark')
  const [notice, setNotice] = useState('')
  /** Where the most recent response came from. Starts optimistic in real mode. */
  const [dataSource, setDataSource] = useState<DataSource>(USE_MOCK ? 'mock' : 'aws')

  // Refs keep async flows free of stale closures and let us cancel them.
  const micStateRef = useRef<MicState>('ready')
  const receiptStateRef = useRef<ReceiptState>('idle')
  const voiceRunRef = useRef(0)
  const receiptRunRef = useRef(0)
  const recordingRef = useRef<ActiveRecording | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const languageRef = useRef(languageCode)
  const audioEnabledRef = useRef(audioEnabled)

  useEffect(() => {
    languageRef.current = languageCode
  }, [languageCode])
  useEffect(() => {
    audioEnabledRef.current = audioEnabled
  }, [audioEnabled])

  const updateMic = useCallback((next: MicState) => {
    micStateRef.current = next
    setMicState(next)
  }, [])

  const updateReceipt = useCallback((next: ReceiptState) => {
    receiptStateRef.current = next
    setReceiptState(next)
  }, [])

  const cancelSpeech = useCallback(() => {
    audioRef.current?.pause()
    audioRef.current = null
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])

  useEffect(
    () => () => {
      voiceRunRef.current++
      receiptRunRef.current++
      recordingRef.current?.stop()
      cancelSpeech()
    },
    [cancelSpeech],
  )

  // ── Voice: TAP TO ASK ──
  const playResponse = useCallback(async (payload: VoiceQueryResponse, lang: string) => {
    const started = Date.now()
    if (audioEnabledRef.current) {
      const playback = (async () => {
        if (payload.audioBase64) {
          try {
            await playBase64Audio(payload.audioBase64, payload.audioMimeType ?? 'audio/mpeg', audioRef)
            return
          } catch {
            // Polly audio unusable → fall through to the browser voice.
          }
        }
        await speakWithBrowser(payload.responseText, lang)
      })()
      await Promise.race([playback, sleep(MAX_SPEAK_MS)])
    }
    const elapsed = Date.now() - started
    if (elapsed < MIN_SPEAK_MS) await sleep(MIN_SPEAK_MS - elapsed)
  }, [])

  const toggleMic = useCallback(async () => {
    // Real mode: a second tap while listening ends the recording early.
    if (micStateRef.current === 'listening') {
      recordingRef.current?.stop()
      return
    }
    if (micStateRef.current !== 'ready') return

    const runId = ++voiceRunRef.current
    const isStale = () => runId !== voiceRunRef.current
    const lang = languageRef.current

    setNotice('')
    cancelSpeech()
    setHindiResponseText('')
    updateMic('listening')

    try {
      let request: VoiceQueryRequest = { language: lang }
      if (USE_MOCK) {
        await sleep(MOCK_LISTEN_MS)
      } else {
        try {
          const recording = await startRecording(MAX_RECORD_MS)
          recordingRef.current = recording
          const audio = await recording.result
          recordingRef.current = null
          request = { language: lang, audio }
        } catch {
          recordingRef.current = null
          setNotice('Microphone unavailable — playing the demo answer instead.')
          await sleep(MOCK_LISTEN_MS)
        }
      }
      if (isStale()) return

      updateMic('thinking')
      const res = await voiceQuery(request)
      if (isStale()) return

      setDataSource(res.source)
      setHindiResponseText(res.data.responseText)
      updateMic('speaking')
      await playResponse(res.data, lang)
    } catch (error) {
      console.error('[useAaharVani] voice flow failed', error)
      if (!isStale()) setNotice('The voice assistant hit a problem. Please tap the mic and try again.')
    } finally {
      if (!isStale()) updateMic('ready')
    }
  }, [cancelSpeech, playResponse, updateMic])

  // ── Receipt scan ──
  const runReceiptScan = useCallback(
    async (input: { sample?: SampleReceipt; image?: File }) => {
      if (receiptStateRef.current === 'scanning') return
      const runId = ++receiptRunRef.current
      setNotice('')
      setDiscrepancyAlert(null)
      updateReceipt('scanning')

      const res = await verifyReceipt(input)
      if (runId !== receiptRunRef.current) return

      const { riceScannedKg, status, alertMessage, shortageKg } = res.data
      setDataSource(res.source)
      setScannedRiceKg(riceScannedKg)
      if (status === 'discrepancy') {
        setDiscrepancyAlert(alertMessage ?? shortageAlert(shortageKg))
        updateReceipt('discrepancy')
      } else {
        setDiscrepancyAlert(null)
        updateReceipt('matched')
      }
    },
    [updateReceipt],
  )

  /** "Test Discrepancy Receipt (12kg Rice)" / "Test Matching Receipt (15kg Rice)". */
  const scanSampleReceipt = useCallback(
    async (sample: SampleReceipt) => {
      if (receiptStateRef.current === 'scanning') return
      setActiveSample(sample)
      await runReceiptScan({ sample })
    },
    [runReceiptScan],
  )

  const scanUploadedReceipt = useCallback(
    async (image: File) => {
      setActiveSample(null)
      await runReceiptScan({ image })
    },
    [runReceiptScan],
  )

  /** Back to the empty "Awaiting receipt scan" state (also cancels an in-flight scan). */
  const resetReceipt = useCallback(() => {
    receiptRunRef.current++
    updateReceipt('idle')
    setScannedRiceKg(0)
    setDiscrepancyAlert(null)
    setActiveSample(null)
  }, [updateReceipt])

  // ── Grievance ──
  const shortageKg = receiptState === 'discrepancy' ? Math.max(0, RICE_QUOTA_KG - scannedRiceKg) : 0

  const openGrievance = useCallback(async () => {
    if (receiptState !== 'discrepancy' || grievanceBusy) return
    setGrievanceBusy(true)
    try {
      const estimatedValueInr = round2((shortageKg / RICE_QUOTA_KG) * RICE_QUOTA_PRICE_INR)
      const res = await logGrievance({
        beneficiaryName: DEMO_BENEFICIARY.name,
        rationCard: DEMO_BENEFICIARY.rationCard,
        shop: DEMO_BENEFICIARY.shop,
        item: 'Rice',
        quotaKg: RICE_QUOTA_KG,
        receivedKg: scannedRiceKg,
        shortageKg,
        estimatedValueInr,
      })
      setDataSource(res.source)
      setAuditHash(res.data.auditHash)
      setGrievance({
        ticketId: res.data.ticketId,
        recordedAt: new Date(res.data.recordedAt).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
        shortageKg,
        estimatedValueInr,
        source: res.source,
      })
      setIsGrievanceOpen(true)
    } finally {
      setGrievanceBusy(false)
    }
  }, [receiptState, grievanceBusy, shortageKg, scannedRiceKg])

  const closeGrievance = useCallback(() => setIsGrievanceOpen(false), [])

  // ── Theme ──
  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])

  return {
    // voice
    micState,
    isListening: micState === 'listening',
    /** Latest agent answer. Hindi by default; follows the selected language. */
    hindiResponseText,
    toggleMic,
    // receipt
    receiptState,
    scannedRiceKg,
    discrepancyAlert,
    activeSample,
    shortageKg,
    scanSampleReceipt,
    scanUploadedReceipt,
    resetReceipt,
    // grievance
    isGrievanceOpen,
    auditHash,
    grievance,
    grievanceBusy,
    openGrievance,
    closeGrievance,
    // shared
    theme,
    toggleTheme,
    notice,
    setNotice,
    dataSource,
  }
}
