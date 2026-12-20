'use client'

import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight, AudioLines, BadgeCheck, Check, ChevronDown, CircleAlert, Download,
  FileImage, FlaskConical, Headphones, Languages, MapPin, Mic, Mic2, Moon, Package, Phone, ScanLine,
  ShieldCheck, Sparkles, Sun, Upload, Volume2, Waves, Wheat, X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAaharVani } from '@/hooks/useAaharVani'
import { MOCK_ANSWERS, USE_MOCK } from '@/lib/aws-client'

type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking'
type Language = { name: string; native: string; speech: string }

const languages: Language[] = [
  { name: 'Hindi', native: 'हिंदी', speech: 'hi-IN' },
  { name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { name: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { name: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { name: 'English', native: 'English', speech: 'en-IN' },
]

const quotaRows = [
  { item: 'Rice', local: 'चावल', official: '15 kg', receipt: '12 kg', price: '₹45.00', discrepancy: true },
  { item: 'Wheat', local: 'गेहूँ', official: '10 kg', receipt: '10 kg', price: '₹20.00', discrepancy: false },
  { item: 'Sugar', local: 'चीनी', official: '1 kg', receipt: '1 kg', price: '₹13.50', discrepancy: false },
]

const prompts: Record<string, string> = {
  Hindi: 'मेरा इस महीने का राशन कोटा कितना है?',
  Tamil: 'இந்த மாதம் எனக்கு எவ்வளவு ரேஷன் கிடைக்கும்?',
  Bengali: 'এই মাসে আমি কতটা রেশন পাব?',
  Marathi: 'या महिन्यात मला किती रेशन मिळेल?',
  English: 'What is my ration quota this month?',
}

const hindiAudioResponse = 'आपका इस महीने का कोटा 15 किलो चावल और 10 किलो गेहूँ है।'

function OrbitalVisualizer({ state }: { state: VoiceState }) {
  return (
    <div className={`orbital orbital--${state}`} aria-hidden="true">
      <motion.div className="orbital__ring orbital__ring--outer" animate={{ rotate: state === 'processing' ? 360 : 0 }} transition={{ duration: 14, repeat: state === 'processing' ? Infinity : 0, ease: 'linear' }} />
      <motion.div className="orbital__ring orbital__ring--inner" animate={{ rotate: state === 'processing' ? -360 : 0, scale: state === 'listening' ? [1, 1.06, 1] : 1 }} transition={{ duration: state === 'listening' ? 2 : 11, repeat: state === 'listening' || state === 'processing' ? Infinity : 0, ease: 'linear' }} />
      <motion.div className="orbital__core" animate={{ scale: state === 'idle' ? 1 : [1, 1.045, 1] }} transition={{ duration: state === 'speaking' ? 0.55 : 1.8, repeat: state === 'idle' ? 0 : Infinity, ease: 'easeInOut' }}>
        {state === 'speaking' ? <span className="orbital__bars" aria-hidden="true">{[0, 1, 2, 3, 4].map((bar) => <i key={bar} style={{ animationDelay: `${bar * 90}ms` }} />)}</span> : state === 'processing' ? <Sparkles size={34} strokeWidth={1.5} /> : <Waves size={38} strokeWidth={1.5} />}
      </motion.div>
      <span className="orbital__spark orbital__spark--one" />
      <span className="orbital__spark orbital__spark--two" />
      <span className="orbital__spark orbital__spark--three" />
    </div>
  )
}

export default function AaharVaniDashboard() {
  const [language, setLanguage] = useState(languages[0])
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [audioResponseVisible, setAudioResponseVisible] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)
  const [highContrast, setHighContrast] = useState(false)
  const [largeText, setLargeText] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const {
    micState, isListening, hindiResponseText, toggleMic,
    receiptState, scannedRiceKg, discrepancyAlert, activeSample, shortageKg,
    scanSampleReceipt, scanUploadedReceipt, resetReceipt,
    isGrievanceOpen, auditHash, grievance, grievanceBusy, openGrievance, closeGrievance,
    theme, toggleTheme, notice, setNotice, dataSource,
  } = useAaharVani({ languageCode: language.speech, audioEnabled })

  // The v0 stylesheet keys off idle / processing, the hook speaks ready / thinking.
  const voiceState: VoiceState = micState === 'ready' ? 'idle' : micState === 'thinking' ? 'processing' : micState
  const listenText = MOCK_ANSWERS[language.speech] ?? MOCK_ANSWERS['hi-IN']
  const scanning = receiptState === 'scanning'
  const verified = receiptState === 'discrepancy' || receiptState === 'matched'
  const live = !USE_MOCK // configured for real AWS calls
  const connected = dataSource === 'aws' // last response really came from AWS
  const grievanceLogged = grievance?.source === 'aws'
  const backendLabel = connected ? 'Backend: AWS' : live ? 'Backend: AWS unreachable · mock fallback active' : 'Backend: local mock data'

  useEffect(() => {
    setSpeechSupported('speechSynthesis' in window)
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [])

  useEffect(() => () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl)
  }, [fileUrl])

  useEffect(() => {
    setAudioResponseVisible(false)
    setAudioPlaying(false)
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [language])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (isGrievanceOpen && !dialog.open) dialog.showModal()
    if (!isGrievanceOpen && dialog.open) dialog.close()
  }, [isGrievanceOpen])

  const downloadComplaintReceipt = async () => {
    if (!grievance) return
    const { jsPDF } = await import('jspdf')
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
    const left = 48
    let top = 62
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(20)
    pdf.text(grievanceLogged ? 'AaharVani Grievance Receipt' : 'AaharVani Demo Grievance Receipt', left, top)
    top += 34
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(11)
    const lines = [
      ...(grievanceLogged
        ? ['Logged to the AaharVani audit ledger on AWS. Not submitted to any government portal.', 'No SMS alert was sent.']
        : ['SIMULATION ONLY - This record was not submitted to any government portal.', 'No SMS alert was sent. This PDF is a local demo download.']),
      '',
      `Grievance Ticket: #${grievance.ticketId}`,
      'Beneficiary: Ramesh Kumar',
      'Ration Card: RC-0924-UP-2026',
      'Fair Price Shop: Shopkeeper #402 - Rampur, Varanasi',
      `Discrepancy: ${Number(grievance.shortageKg.toFixed(1))} kg rice missing`,
      `Estimated value: INR ${grievance.estimatedValueInr.toFixed(2)}`,
      `Recorded: ${grievance.recordedAt}`,
      '',
      grievanceLogged ? 'Audit SHA-256:' : 'Demo audit SHA-256:',
      `sha256:${auditHash}`,
    ]
    for (const line of lines) {
      const wrapped = pdf.splitTextToSize(line, 500)
      pdf.text(wrapped, left, top)
      top += Math.max(18, wrapped.length * 15)
    }
    pdf.save(`aaharvani-${grievanceLogged ? '' : 'demo-'}grievance-${grievance.ticketId}.pdf`)
  }

  const useFile = useCallback((nextFile?: File) => {
    if (!nextFile || scanning) return
    if (!nextFile.type.startsWith('image/')) {
      setNotice('Please choose a photo in JPG, PNG, or another image format.')
      return
    }
    if (nextFile.size > 10 * 1024 * 1024) {
      setNotice('That photo is larger than 10 MB. Please choose a smaller image.')
      return
    }
    setNotice('')
    resetReceipt()
    setFile(nextFile)
    setFileUrl(URL.createObjectURL(nextFile))
  }, [scanning, resetReceipt, setNotice])

  const selectDemoReceipt = (mode: 'discrepancy' | 'matching') => {
    setFile(null)
    setFileUrl(null)
    void scanSampleReceipt(mode)
  }

  const playHindiResponse = () => {
    setAudioResponseVisible(true)
    setNotice('')
    if (!('speechSynthesis' in window)) {
      setAudioPlaying(false)
      setNotice('Speech playback is not available in this browser. The response is shown below.')
      return
    }
    if (!audioEnabled) {
      setAudioPlaying(false)
      setNotice('Audio is muted. The response is shown below.')
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(listenText)
    utterance.lang = language.speech
    utterance.rate = 0.86
    utterance.onend = () => setAudioPlaying(false)
    utterance.onerror = () => setAudioPlaying(false)
    setAudioPlaying(true)
    window.speechSynthesis.speak(utterance)
  }

  const verifyReceipt = () => {
    if (file) { void scanUploadedReceipt(file); return }
    if (activeSample) { void scanSampleReceipt(activeSample); return }
    inputRef.current?.click()
  }

  return (
    <main className={`dashboard${theme === 'light' ? ' dashboard--light' : ''}${highContrast ? ' dashboard--contrast' : ''}${largeText ? ' dashboard--large' : ''}`} data-theme={theme}>
      <div className="ambient ambient--one" aria-hidden="true" />
      <div className="ambient ambient--two" aria-hidden="true" />
      <header className="topbar">
        <a className="brand" href="#home" aria-label="AaharVani home">
          <span className="brand__mark"><AudioLines size={23} strokeWidth={2.2} /></span>
          <span className="brand__name">Aahar<span>Vani</span><span className="brand__devanagari">आहारवाणी</span></span>
        </a>
        <div className="powered"><span className="powered__dot" />Interactive voice demo</div>
        <div className="access-tools">
          <button className="icon-button theme-toggle" type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} aria-pressed={theme === 'light'} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>
          <button className={`access-button${highContrast ? ' access-button--on' : ''}`} onClick={() => setHighContrast((value) => !value)} aria-pressed={highContrast} aria-label="Toggle high contrast">
            <span className="contrast-glyph" aria-hidden="true">◐</span><span className="access-label">High contrast</span><span className="switch" aria-hidden="true"><i /></span>
          </button>
          <button className={`icon-button${audioEnabled ? ' icon-button--active' : ''}`} onClick={() => { setAudioEnabled((value) => !value); setAudioPlaying(false); if ('speechSynthesis' in window) window.speechSynthesis.cancel() }} aria-label={audioEnabled ? 'Mute spoken responses' : 'Enable spoken responses'} aria-pressed={audioEnabled}><Headphones size={19} /></button>
          <button className={`icon-button${largeText ? ' icon-button--active' : ''}`} onClick={() => setLargeText((value) => !value)} aria-label="Toggle larger text" aria-pressed={largeText}><span className="text-size-icon">A+</span></button>
        </div>
      </header>

      <div className="page-shell" id="home">
        <section className="beneficiary-bar" aria-label="Demo beneficiary and ration shop details">
          <div className="beneficiary-identity"><span className="beneficiary-avatar" aria-hidden="true">RK</span><div className="beneficiary-details"><strong>Ramesh Kumar</strong><span>Ration Card <b>RC-0924-UP-2026</b></span></div></div>
          <div className="beneficiary-meta"><span><small>CATEGORY</small><b>NFSA · PHH</b></span><span className="beneficiary-divider" aria-hidden="true" /><span><small>FAIR PRICE SHOP</small><b><MapPin size={13} /> #402 · Rampur</b></span></div>
          <a className="header-helpline" href="tel:1967"><Phone size={15} />Call 1967 <span>Helpline</span></a>
          <span className="beneficiary-demo">DEMO PROFILE</span>
        </section>
        <section className="welcome-row" aria-labelledby="welcome-title">
          <div><p className="eyebrow"><span className="live-dot" /> PUBLIC DISTRIBUTION SYSTEM · INDIA</p><h1 id="welcome-title">Your ration, <span>your rights.</span></h1><p className="welcome-copy">Speak naturally. Check your quota. Know exactly what you&apos;re entitled to.</p></div>
          <button className="month-select" aria-label="Current ration month"><span className="month-indicator" /><span><small>RATION MONTH</small><strong>December 2026</strong></span><ChevronDown size={17} /></button>
        </section>

        <section className="language-bar" aria-label="Choose your language">
          <span className="language-title"><Languages size={16} /> <span>Choose your language</span></span>
          <div className="language-options" role="group" aria-label="Language">
            {languages.map((item) => <button key={item.name} className={`language-pill${language.name === item.name ? ' language-pill--selected' : ''}`} onClick={() => setLanguage(item)} aria-pressed={language.name === item.name}><span className="language-native">{item.native}</span><span className="language-english">{item.name}</span></button>)}
          </div>
        </section>

        <div className="dashboard-grid">
          <section className="glass-card voice-card" aria-labelledby="voice-title">
            <div className="card-heading"><div><span className="section-kicker">YOUR VOICE ASSISTANT</span><h2 id="voice-title">How can I help you?</h2></div><span className="agent-chip"><span className="agent-chip__pulse" />VOICE DEMO</span></div>
            <div className="voice-content">
              <div className="voice-stage"><OrbitalVisualizer state={voiceState} /><div className={`voice-state voice-state--${voiceState}`} role="status" aria-live="polite"><span className="voice-state__dot" />{voiceState === 'idle' ? 'Ready when you are' : voiceState === 'listening' ? 'Listening…' : voiceState === 'processing' ? (live ? 'Agent thinking…' : 'Demo agent thinking…') : `Responding in ${language.name}…`}</div></div>
              <button className={`talk-button${voiceState !== 'idle' ? ' talk-button--active' : ''}`} onClick={toggleMic} disabled={micState === 'thinking' || micState === 'speaking' || (isListening && !live)} aria-label={voiceState === 'idle' ? 'Start voice assistant demo' : `Assistant is ${voiceState}`}>
                <AnimatePresence mode="wait"><motion.span key={voiceState === 'idle' ? 'mic' : 'active'} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} transition={{ duration: 0.15 }}>{voiceState === 'idle' ? <Mic size={26} strokeWidth={2.1} /> : <AudioLines size={26} strokeWidth={2.1} />}</motion.span></AnimatePresence>
              </button>
              <span className="talk-caption">{voiceState === 'idle' ? 'TAP TO ASK' : isListening && live ? 'TAP WHEN DONE' : 'ONE MOMENT'}</span>
              <div className="transcript"><div className="transcript-label"><span className="transcript-icon"><Mic2 size={14} /></span><span>{voiceState === 'speaking' ? 'YOUR ANSWER' : 'TRY ASKING'}</span><span className="transcript-lang">{language.native}</span></div><p lang={language.speech}>{voiceState === 'speaking' ? hindiResponseText : `“${prompts[language.name]}”`}</p><span className="transcript-translation">{voiceState === 'speaking' ? 'Your monthly entitlement, explained simply' : language.name === 'Hindi' ? 'What is my ration quota for this month?' : 'Tap the microphone and ask in your language'}</span><button className={`listen-response${audioPlaying ? ' listen-response--playing' : ''}`} type="button" onClick={playHindiResponse} aria-pressed={audioPlaying}><motion.span animate={audioPlaying ? { scale: [1, 1.16, 1] } : { scale: 1 }} transition={{ duration: 0.65, repeat: audioPlaying ? Infinity : 0 }}><Volume2 size={15} /></motion.span>{audioPlaying ? `Playing ${language.name} response…` : `Listen to ${language.name} voice response`}</button>{audioResponseVisible && <p className="audio-response" lang={language.speech} role="status" aria-live="polite">{listenText}</p>}<span className="audio-disclaimer">{connected ? 'Spoken replies use Amazon Polly, with browser speech as backup.' : 'Uses browser speech synthesis; Amazon Polly is not connected.'}{speechSupported ? ' Speech is available.' : ' Speech is unavailable in this browser.'}</span></div>
              <div className="voice-legend" aria-label="Assistant stages"><span><i className="legend-dot legend-dot--cyan" />Listening</span><span><i className="legend-dot legend-dot--violet" />Thinking</span><span><i className="legend-dot legend-dot--green" />Speaking</span></div>
            </div>
            <div className="voice-footnote"><ShieldCheck size={15} /><span>{connected ? 'Your voice query is sent to AWS to get your answer.' : 'Your conversation stays private on this device.'}</span><span className="demo-label">INTERACTIVE DEMO</span></div>
          </section>

          <section className="glass-card receipt-card" aria-labelledby="receipt-title">
            <div className="card-heading"><div><span className="section-kicker">RECEIPT CHECK</span><h2 id="receipt-title">Scan your receipt</h2></div><span className="vision-icon"><ScanLine size={19} /></span></div>
            <p className="receipt-intro">We&apos;ll compare your shop receipt with your official monthly quota.</p>
            <input ref={inputRef} className="sr-only" type="file" accept="image/*" aria-label="Choose a ration receipt photo" onChange={(event) => useFile(event.target.files?.[0])} />
            <div className={`scanner-frame${dragging ? ' scanner-frame--dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); useFile(event.dataTransfer.files?.[0]) }}>
            <button type="button" className={`scanner${scanning ? ' scanner--scanning' : ''}${fileUrl ? ' scanner--has-file' : ''}`} onClick={() => inputRef.current?.click()} disabled={scanning} aria-label={file ? `Selected receipt: ${file.name}. Click to choose another photo` : 'Upload receipt photo'}>
              {fileUrl ? <><img className="scanner__preview" src={fileUrl} alt="Preview of uploaded ration receipt" /><span className="scanner__file"><FileImage size={15} />{file?.name}</span></> : <><span className="scanner__corners scanner__corners--tl" /><span className="scanner__corners scanner__corners--tr" /><span className="scanner__corners scanner__corners--bl" /><span className="scanner__corners scanner__corners--br" /><span className="scanner__upload-icon"><Upload size={21} /></span><strong>Drop a receipt photo here</strong><span className="scanner__or">or tap to choose from your phone</span><span className="scanner__formats">JPG, PNG · UP TO 10 MB</span></>}{scanning && <span className="scan-laser" aria-hidden="true" />}
            </button>
            <div className="demo-receipts" role="group" aria-label="Try a sample receipt">
              <span className="demo-receipts__label">QUICK TEST</span>
              <button type="button" className={`demo-receipt${activeSample === 'discrepancy' ? ' demo-receipt--selected' : ''}`} onClick={() => selectDemoReceipt('discrepancy')} disabled={scanning} aria-pressed={activeSample === 'discrepancy'}><FlaskConical size={14} />Test Discrepancy Receipt (12kg Rice)</button>
              <button type="button" className={`demo-receipt${activeSample === 'matching' ? ' demo-receipt--selected' : ''}`} onClick={() => selectDemoReceipt('matching')} disabled={scanning} aria-pressed={activeSample === 'matching'}><Check size={14} />Test Matching Receipt (15kg Rice)</button>
            </div>
            </div>
            {notice && <p className="notice" role="alert"><CircleAlert size={15} />{notice}</p>}
            <button className={`verify-button${verified ? ' verify-button--done' : ''}`} onClick={verifyReceipt} disabled={scanning}>
              {scanning ? <><span className="button-spinner" />{live ? 'Scanning receipt…' : 'Scanning demo receipt…'}</> : verified ? <><Check size={18} />{live ? 'Receipt checked' : 'Demo receipt checked'}</> : <><ScanLine size={18} />{live ? 'Scan receipt' : 'Run demo receipt scan'}<ArrowRight size={17} /></>}
            </button>
            <div className="receipt-note"><ShieldCheck size={15} /><span>{connected ? 'Your receipt photo is sent to AWS for scanning.' : 'Photo is only used for this demo. Nothing is uploaded.'}</span></div>
            <div className="security-badge"><ShieldCheck size={15} /><span>{connected ? <>AWS Lambda <i /> DynamoDB ledger <i /> SHA-256</> : <>Local-only demo <i /> No data sent <i /> Sample SHA-256</>}</span></div>
            {!connected && <p className="security-disclaimer">AWS encryption and server-side verification are not connected in this demo.</p>}
            {verified && <div className="verify-result" role="status"><BadgeCheck size={17} /><span>{connected ? 'Receipt read by Amazon Rekognition and compared with your official quota.' : 'Demo scan simulated. Sample comparison is not based on your photo.'}</span></div>}
          </section>

          <section className="glass-card quota-card" aria-labelledby="quota-title">
            <div className="card-heading quota-heading"><div><span className="section-kicker">MONTHLY ENTITLEMENT · DEC 2026</span><h2 id="quota-title">Your quota at a glance</h2></div><div className="quota-scheme"><span className="scheme-dot" />NFSA · PHH</div></div>
            <div className="quota-table-wrap"><table className="quota-table"><thead><tr><th scope="col">ITEM</th><th scope="col"><span className="table-head-icon"><ShieldCheck size={14} /> OFFICIAL QUOTA</span></th><th scope="col"><span className="table-head-icon"><ScanLine size={14} /> RECEIPT SAMPLE</span></th><th scope="col">PRICE</th><th scope="col"><span className="sr-only">Status</span></th></tr></thead><tbody>{quotaRows.map((row) => { const isRice = row.item === 'Rice'; const discrepancy = isRice && receiptState === 'discrepancy'; const receiptAmount = isRice ? !verified ? '—' : `${scannedRiceKg} kg` : row.receipt; return <tr key={row.item}><th scope="row"><span className="grain-icon" aria-hidden="true">{row.item === 'Sugar' ? <Package size={16} /> : <Wheat size={16} />}</span><span>{row.item}<small>{row.local}</small></span></th><td className="quota-amount" data-label="Official quota">{row.official}</td><td className={`receipt-amount${discrepancy ? ' receipt-amount--warning' : ''}`} data-label="Receipt sample">{receiptAmount}</td><td className="price-amount" data-label="Price">{row.price}</td><td data-label="Status">{isRice && !verified ? <span className="pending-badge">{scanning ? 'Scanning…' : 'Not scanned'}</span> : discrepancy ? <span className="discrepancy-badge">−{Number(shortageKg.toFixed(1))} kg</span> : <span className="match-badge"><Check size={13} />Verified</span>}</td></tr>})}</tbody></table></div>
            <div className={`quota-summary${receiptState === 'matched' ? ' quota-summary--matched' : !verified ? ' quota-summary--empty' : ''}`} role="status" aria-live="polite"><div className="summary-symbol">{receiptState === 'matched' ? <Check size={18} /> : !verified ? <ScanLine size={18} /> : <CircleAlert size={18} />}</div><p><strong>{receiptState === 'matched' ? 'Receipt matches your quota' : !verified ? 'Awaiting receipt scan' : discrepancyAlert ?? '⚠️ Shortage Detected: Rice short by 3 kg.'}</strong><span>{receiptState === 'matched' ? 'The sample receipt shows your full 15 kg rice quota.' : !verified ? live ? 'Upload a receipt photo or choose a quick-test receipt.' : 'Choose a quick-test receipt to begin the local scan.' : `Your receipt shows ${scannedRiceKg} kg. Your full quota is 15 kg.`}</span></p><button className="summary-action" onClick={openGrievance} disabled={receiptState !== 'discrepancy' || grievanceBusy} aria-label="Log a demo complaint for the rice discrepancy">Log Complaint <ArrowRight size={16} /></button></div>
            <div className="audit-snippet"><code>Audit Hash: {auditHash ? `sha256:${auditHash.slice(0, 10)}…${auditHash.slice(-4)}` : 'created when you log a complaint'}</code><span>{grievanceLogged ? 'SHA-256 ledger entry · Amazon DynamoDB' : 'Illustrative hash only · Amazon DynamoDB is not connected'}</span></div>
            <div className="quota-foot"><span><BadgeCheck size={15} /> Based on your official monthly entitlement</span><span>DEMO DATA</span></div>
          </section>

          <section className="glass-card help-card" aria-label="PDS help">
            <div className="help-icon"><Headphones size={20} /></div><div className="help-copy"><span className="section-kicker">NEED A HAND?</span><strong>We&apos;re here to help.</strong><span>Ask a question in your language, or get help at your ration shop.</span></div><a className="help-link" href="tel:1967" aria-label="Call PDS helpline 1967">Call 1967 <ArrowRight size={15} /></a>
          </section>
        </div>
        <footer className="footer"><span>AaharVani <span className="footer-dot">·</span> A citizen-first PDS companion</span><span className="footer-right"><ShieldCheck size={13} /> Demo experience <span className="footer-dot">·</span> No government affiliation</span></footer>
        <details className="system-health">
          <summary><span><span className="system-health__dot" />Demo system diagnostics</span><span>{backendLabel}</span></summary>
          <div className="system-health__grid">
            <div><span>Browser speech synthesis</span><strong>{speechSupported ? 'Available in this browser' : 'Unavailable in this browser'}</strong></div>
            <div><span>Receipt scanner</span><strong>{connected ? 'Amazon Rekognition via Lambda' : 'Local visual simulation only'}</strong></div>
            <div><span>AWS Strands · Rekognition · KMS</span><strong>{connected ? 'Connected' : live ? 'Unreachable · using mock data' : 'Not connected'}</strong></div>
            <div><span>State portal · SMS dispatch</span><strong>Not connected</strong></div>
          </div>
        </details>
      </div>
      <dialog ref={dialogRef} className="grievance-dialog" aria-labelledby="grievance-title" onClose={closeGrievance} onClick={(event) => { if (event.target === event.currentTarget) closeGrievance() }}>
        <motion.section className="grievance-sheet" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.18 }}>
          <div className="grievance-heading"><span className="summary-symbol"><CircleAlert size={18} /></span><button className="icon-button" onClick={closeGrievance} aria-label="Close complaint summary"><X size={18} /></button></div>
          <span className="section-kicker">{grievanceLogged ? 'PDS GRIEVANCE · AUDIT LEDGER' : 'SIMULATED PDS GRIEVANCE'}</span>
          <h2 id="grievance-title">Grievance Ticket #{grievance?.ticketId}</h2>
          <p className="grievance-copy">{grievanceLogged ? 'This record was written to the AaharVani audit ledger. It has not been filed with any government portal.' : 'Review and download this local demo record. It is not a real complaint.'}</p>
          <div className="grievance-fields">
            <div><span>BENEFICIARY</span><strong>Ramesh Kumar <small>Ration Card RC-0924-UP-2026</small></strong></div>
            <div><span>FAIR PRICE SHOP</span><strong>Shopkeeper #402 - Rampur, Varanasi</strong></div>
            <div><span>DISCREPANCY SUMMARY</span><strong>{Number((grievance?.shortageKg ?? shortageKg).toFixed(1))} kg Rice missing <small>Estimated value: ₹{(grievance?.estimatedValueInr ?? 0).toFixed(2)}</small></strong></div>
            <div><span>{grievanceLogged ? 'DISPATCH STATUS' : 'DISPATCH STATUS · DEMO ONLY'}</span><strong>{grievanceLogged ? 'Logged to AWS audit ledger · not sent to State PDS Portal' : 'Not submitted to State PDS Portal'}</strong></div>
            <div><span>{grievanceLogged ? 'SMS STATUS' : 'SMS STATUS · DEMO ONLY'}</span><strong>No SMS was sent</strong></div>
            <div><span>{grievanceLogged ? 'RECORDED' : 'RECORDED LOCALLY'}</span><strong>{grievance?.recordedAt}</strong></div>
            <div><span>{grievanceLogged ? 'SHA-256 AUDIT HASH · NOT A PORTAL RECEIPT' : 'DEMO SHA-256 AUDIT HASH · NOT A PORTAL RECEIPT'}</span><code>sha256:{auditHash}</code></div>
          </div>
          <div className="grievance-status"><ShieldCheck size={16} /><span>{grievanceLogged ? 'LOGGED TO AWS · NO PORTAL OR SMS WAS CONTACTED' : 'SIMULATION ONLY · NO PORTAL OR SMS WAS CONTACTED'}</span></div>
          <div className="grievance-actions"><button className="grievance-download" onClick={downloadComplaintReceipt}><Download size={16} />Download Receipt PDF</button><button className="grievance-done" onClick={closeGrievance}>Close</button></div>
        </motion.section>
      </dialog>
      <AnimatePresence>{notice && !file && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><CircleAlert size={17} /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16} /></button></motion.div>}</AnimatePresence>
    </main>
  )
}