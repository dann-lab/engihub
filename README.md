# NIGINE — Nigerian Engineering Study, CBT, SIWES & Community Platform

NIGINE is a full-stack learning, exam-practice, SIWES career, and student community web app built for engineering undergraduates and graduates across Nigerian universities and polytechnics.

Core promise: **"Study smarter, practise like it's the exam, and land your SIWES."**

---

## Core Modules

1. **Engi AI Tutor (`/tutor`)**: Streaming engineering tutor supporting KaTeX equations, step-by-step SI units, tables, code blocks, inline SVG diagrams, 4 explanation styles (`Explain like I'm new`, `Exam mode`, `Deep dive`, `Real-life example`), follow-up actions, saved course chat history, and wrong-answer reporting.
2. **Private Notes Upload & Explainer (`/notes`)**: Upload PDFs, DOCX, PPTX slides, or photos of handwritten notes/whiteboards (with OCR). Chunked processing generates section-by-section explanations, glossary, KaTeX formula sheet, likely exam questions, interactive flashcards, grounded "Ask this document" chat, and 1-tap CBT generation. Files are private to the student and deletable anytime.
3. **CBT Practice Simulator & Courses (`/cbt`, `/courses`)**: Timed exam hall UI with live countdown, auto-submit on timeout, question palette (answered/unanswered/flagged), Practice vs Exam modes, MCQ / True-False / Numerical (with units) / Short fill-in formats, AI CBT generation, student-created sets, topic-by-topic weak-area drills, Exam Date study planner, and accurate Africa/Lagos daily study streak tracking.
4. **SIWES Placement Finder & Logbook Hub (`/siwes`)**: Honest directory of real Nigerian engineering organizations with official website links (`Verify before applying`), interactive Nigeria map + Near Me geolocation distance sorting, Match Me profile scoring, student reviews & submissions (admin-approved), Application Tracker, AI Application Letter & Mock Interview prep, ITF checklist, and daily/weekly Logbook Assistant with Print/PDF export.
5. **Engineering Student Community (`/community`)**: Short-form posts, university & discipline rooms, stars & reputation tiers, mutual-follower DMs, branded QR invites + scanner, offline engineering calculators (`/resources`), campus events, and Admin Console (`/admin`).

---

## Local Development

```bash
npm install
cp .env.example .env
# Fill in GEMINI_API_KEY (server-only) and VITE_FIREBASE_* values in .env
npm run dev
```

App runs on `http://localhost:3000` with Express serving `/api/ai/*` and Vite middleware.

---

## Environment Variables

Configure these in `.env` locally and in **Netlify Site Configuration → Environment variables**:

- `GEMINI_API_KEY` — **Server-side only** (used by `server.ts` locally and `netlify/functions/ai.mjs` on Netlify; never prefixed with `VITE_`).
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_DATABASE_ID` (optional if using a named Firestore database)
- `VITE_SITE_URL` (your production domain, e.g. `https://your-site.netlify.app`)

---

## Deploying to Netlify

`netlify.toml` and `public/_redirects` are preconfigured:
- **Build command**: `npm run build`
- **Publish directory**: `dist`
- **Functions directory**: `netlify/functions` (routes `/api/ai/*` to `/.netlify/functions/ai/:splat` with streaming SSE support)
- **SPA fallback**: `/* -> /index.html` (`200`)

### Important: Firebase Authorized Domains & Rules
1. In **Firebase Console → Authentication → Settings → Authorized domains**, add your Netlify domain (`your-site.netlify.app` and any custom domain) so Google Sign-In and Email/Password login work identically on Netlify.
2. Deploy Firestore rules (`firestore.rules`), Firestore composite indexes (`firestore.indexes.json`), and Storage rules (`storage.rules`) to your Firebase project:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```

---

## Starter Seed Data

Starter demo content lives in `src/data/seedData.ts` and `src/data/learningSeedData.ts` (clearly flagged with `isSeed: true`). Live entries created via `/admin`, `/cbt`, and `/siwes` automatically merge with or override starter entries.
