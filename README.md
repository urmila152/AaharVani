# AaharVani - Multilingual Voice and Vision PDS Ration Shop Assistant
> **Your Ration, Your Rights.**
> An accessible, dual-theme Voice and Vision web platform built to empower India's Public Distribution System (PDS) beneficiaries to verify food grain entitlements, audit paper receipt slips, and log tamper-evident grievance records.

---

## Hackathon Submission & Technical Overview
- **Event:** Winter Hacks 2026 (Hosted by WeMakeDevs and AWS)
- **Track / Focus:** Building with AWS Cloud Services and Open-Source Tools
- **Project Type:** Multilingual Voice & Vision Civic Technology Platform

---

## Seasonal Relevance: Winter Food Security & Relief Auditing

During the winter season, food security becomes a critical survival necessity for vulnerable rural households across India:
- **Winter Food Grain Defense:** Low-income families rely heavily on their full winter food grain allocations (e.g., 15 kg rice, 10 kg wheat, sugar) for essential daily nutrition and winter warmth. Any unauthorized grain withholding during cold months severely impacts household well-being.
- **Protecting Elderly Citizens in Cold Weather:** Elderly beneficiaries (like 65-year-old Ramesh-ji) face significant health risks traveling repeatedly back and forth in severe morning cold to resolve ration discrepancies. AaharVani provides instant on-the-spot voice query resolution and receipt verification, eliminating exhausting back-and-forth trips.
- **Auditing Winter Special Relief Allocations:** Regional state governments frequently release seasonal winter relief allocations or adjusted crop quotas. AaharVani enables instant auditing of physical paper receipts against official winter quotas to ensure no seasonal relief grain is withheld.
- **Winter Hacks ('Bharat Builds'):** Directly aligns with the Winter Hacks 2026 mission of building high-impact, practical cloud technology ("Bharat Builds") that solves real-world grassroots challenges during the winter season.

---

## Problem and Technical Impact

### The Challenge
In India's Public Distribution System (PDS), millions of elderly, low-literacy, and rural citizens face severe information barriers when claiming their monthly food grain rations:
- **Complex Entitlement Calculation:** Beneficiaries struggle to calculate exact monthly allowances across different family card categories (e.g., NFSA - PHH).
- **Paper Receipt Shortages:** Shopkeepers may issue physical paper slips showing lower grain amounts than official quotas (e.g., issuing 12 kg of rice when official quota is 15 kg).
- **Lack of Proof and Recourse:** Citizens lack an easy, verifiable method to audit receipt slips at the counter and prove discrepancies later.

### The Technical Solution: AaharVani
AaharVani bridges the digital divide through human-centered design and cloud AI:
1. **Voice-First Kiosk:** Beneficiaries speak naturally in regional languages (Hindi, Tamil, Bengali, Marathi, English) to hear their monthly quotas read aloud.
2. **Vision OCR Audit:** Users take or upload a photo of their receipt slip. AI vision OCR extracts itemized lines and compares them against official quotas in real time.
3. **Discrepancy Alerting:** Automatic calculation flags grain shortages (e.g., -3 kg Rice) with clear visual alerts.
4. **Zero-Trust Audit Ledger:** Beneficiaries log complaints with one tap, generating immutable **SHA-256 cryptographic audit hashes** stored on Amazon DynamoDB with AWS KMS envelope encryption.

---

## AWS Architecture & Deep Technical Concepts

AaharVani leverages an end-to-end serverless cloud architecture powered by Amazon Web Services:

```
+-----------------------------------------------------------------------------------+
|                                  USER INTERFACE                                   |
|   Multilingual Voice Kiosk  |  Receipt Vision OCR  |  Grievance Dialog & PDF       |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                               AWS CLOUD INTEGRATION                               |
|                                                                                   |
|  +---------------------+   +---------------------+   +-------------------------+  |
|  |  Amazon Transcribe  |   | AWS Strands Agents  |   |      Amazon Polly       |  |
|  | (Speech-to-Text)    |-->| (Conversational Core|-->| (Regional Speech Synthesis| |
|  |  [Hindi, Tamil...]  |   |   & Orchestration)  |   |     'hi-IN' Voice)      |  |
|  +---------------------+   +---------------------+   +-------------------------+  |
|                                                                                   |
|  +---------------------+   +---------------------+   +-------------------------+  |
|  | Amazon Rekognition  |   |     AWS Lambda      |   |    Amazon DynamoDB     |  |
|  |  (Vision Receipt    |-->| (Serverless Quota   |-->| (SHA-256 Audit Hash    |  |
|  |   OCR Extraction)   |   |  Comparison Engine) |   |    Ledger Storage)     |  |
|  +---------------------+   +---------------------+   +-------------------------+  |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  |                AWS KMS (Key Management Envelope Encryption)                 |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

### AWS Open-Source Stack
- **AWS Strands Agents:** Core conversational agent logic framework orchestrating regional intent handling, query context, and multi-turn voice dialog workflows.

### AWS Cloud Services & Technical Implementation Details
- **Amazon Transcribe:** Converts spoken regional audio queries into structured text inputs for intent processing across regional Indian languages.
- **Amazon Polly:** Synthesizes natural-sounding regional speech (specifically `hi-IN` Hindi audio) to read entitlements aloud to low-literacy beneficiaries.
- **Amazon Rekognition:** Performs optical character recognition (OCR) on paper receipt photos to extract commodity items, weights, and price details.
- **AWS Lambda:** Executes serverless business logic for receipt parsing algorithms, entitlement matrix comparisons, and API Gateway routing.
- **Amazon DynamoDB:** Serves as the high-throughput, serverless database for logging immutable SHA-256 grievance ticket audit hashes.
- **AWS KMS (Key Management Service):** Protects sensitive beneficiary data and audit records using zero-trust envelope encryption.

---

## Advanced Frontend & State Management Concepts

- **React Custom Hook (`useAaharVani`):** Unified state machine managing asynchronous state transitions across `micState` (`ready` -> `listening` -> `thinking` -> `speaking`), `receiptState` (`idle` -> `scanning` -> `discrepancy` -> `matched`), and `grievance` dialog modals.
- **Resilient Mock Fallback Architecture (`aws-client.ts`):** Implements `NEXT_PUBLIC_USE_MOCK` client-side API abstraction. If cloud APIs encounter network latency or offline conditions, the UI gracefully degrades to local deterministic mock state without UI disruption.
- **Accessibility & Inclusive UI Engineering:**
  - Glassmorphic CSS design system with CSS custom properties (`[data-theme="light"]` / `[data-theme="dark"]`).
  - High-contrast mode toggle (`.dashboard--contrast`) meeting WCAG AAA color ratio standards.
  - Dynamic font scale multiplier (`A+` typography scaling).
  - Client-side vector PDF receipt synthesis (`jspdf`) generating tamper-evident offline complaint summaries with SHA-256 audit hashes.

---

## Project Structure

```
aaharvani/
|-- src/
|   |-- app/
|   |   |-- page.tsx               # Main Dashboard Container & Layout
|   |   |-- layout.tsx             # Global Providers, Fonts & Theme Metadata
|   |   +-- globals.css            # CSS Custom Properties & Glassmorphic Tokens
|   |-- components/
|   |   +-- dashboard.tsx          # Voice Kiosk, Vision Scanner & Quota Matrix
|   |-- hooks/
|   |   +-- useAaharVani.ts        # Custom React State Hook for Voice & Vision
|   +-- lib/
|       +-- aws-client.ts          # AWS API Gateway & Mock Fallback Layer
|-- public/                        # Static Assets, Icons & Sample Receipts
|-- package.json                   # Project Dependencies & Scripts
+-- README.md                      # Technical Documentation
```

---

## Getting Started

### Prerequisites
- **Node.js:** v18.0.0 or higher
- **npm / pnpm / yarn**

### Installation & Local Setup

1. **Clone the repository:**
   ```bash
   git clone <your-repository-url>
   cd aaharvani
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables (`.env.local`):**
   ```env
   NEXT_PUBLIC_USE_MOCK=true
   NEXT_PUBLIC_AWS_LAMBDA_URL=https://your-api-gateway-url.amazonaws.com
   ```

4. **Run Development Server:**
   ```bash
   npm run dev
   ```

---

## License & Acknowledgements

- **Event:** Built for **Winter Hacks 2026** (WeMakeDevs and AWS).
- **License:** MIT License -- Free for open-source use and educational adaptation.
- **Acknowledgements:** Built with AWS Strands Agents, Rekognition, Polly, Transcribe, Lambda, DynamoDB, and KMS.
