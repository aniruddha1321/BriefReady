# BriefReady

**Live Application:** [https://www.briefready.dpdns.org/](https://www.briefready.dpdns.org/)

**User Guide:** [https://github.com/aniruddha1321/BriefReady/blob/main/USER_GUIDE.md](https://github.com/aniruddha1321/BriefReady/blob/main/USER_GUIDE.md)

Paste a raw client message and turn it into a project brief you can defend. BriefReady highlights confirmed details and vague wording directly inside the original inquiry, audits five core project decisions, and drafts an editable project brief, deliverables checklist, and prioritized client follow-up questions from verified quotes only. Anything the client did not state stays **To be confirmed**.

For a visual walkthrough with screenshots of every screen, see the **[User Guide](USER_GUIDE.md)**.

---

## Key Features

- **Exact-Quote Verification Gate:** AI-extracted points survive only when their quote is an exact character-for-character substring of the pasted inquiry. Paraphrased guesses and invented specs are dropped automatically.
- **Vague-Wording Detection:** Subjective words (`modern`, `sleek`, `quickly`, `ASAP`, `user-friendly`, and 20+ more) are flagged separately so ambiguous adjectives never sneak into your brief as fixed requirements.
- **5-Pillar Missing Decision Check:** Every inquiry is audited for **Scope**, **Features**, **Content Ownership**, **Timeline**, and **Definition of Done**. Unsettled items remain `To be confirmed`.
- **Context-Aware Client Questions:** Generates natural follow-up questions grounded in confirmed details from the paste, merges related vague adjectives (such as `"modern"` + `"sleek"`) into a single cohesive question, and blocks unstated dates or budgets.
- **Interactive Drag-and-Drop Studio:** Drag highlighted phrases or unsettled gaps directly out of the client message into **Project Brief** cards, **Client Questions**, or the **Deliverables Checklist**, edit inline, reorder items, and copy clean plain text in one click.
- **Persistent Brief History:** Built-in searchable history drawer grouped by date (`Pinned`, `Today`, `Yesterday`, `Previous 7 Days`, `Older`) with pin, inline rename, delete, and automatic browser storage of all edits.
- **24/7 Edge Deployment:** Hosted live on Cloudflare Pages + Cloudflare Pages Functions at [https://www.briefready.dpdns.org/](https://www.briefready.dpdns.org/) with zero cold-start sleep, alongside a full Python FastAPI backend for local development and testing.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Custom CSS
- **Local Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, Official `groq` SDK
- **Production Edge API:** Cloudflare Pages Functions (`frontend/functions/api/`)
- **LLM Extraction:** Groq API (`openai/gpt-oss-20b` at `temperature=0`)
- **Automated Testing:** `pytest` & FastAPI `TestClient`

---

## Run Locally

### 1. Run the FastAPI Backend (Port 8000)

From `backend`:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Add your Groq key in `backend/.env`:

```env
GROQ_API_KEY=your-key
GROQ_MODEL=openai/gpt-oss-20b
```

Start Uvicorn:

```powershell
uvicorn app.main:app --reload --port 8000
```

### 2. Run the React Frontend (Port 5173)

From `frontend`:

```powershell
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/api` requests to the FastAPI server on port `8000`.

---

## Run Automated Tests

From `backend` (with the virtual environment active):

```powershell
python -m pytest -v
```

All 10 tests run deterministically without calling the live Groq API, verifying that fabricated quotes are dropped, purely vague requests confirm nothing, specific requests preserve exact slices, related vague terms combine cleanly, and ungrounded numbers or dates are rejected.

---

## Cloudflare Pages Deployment

BriefReady deploys as a single full-stack Cloudflare Pages project:
- **Root directory:** `frontend`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Environment variable:** `GROQ_API_KEY` (encrypted secret)

Cloudflare automatically serves the Vite build and routes `/api/analyze` and `/api/health` through `frontend/functions/api/`.

---

## Upcoming Roadmap (Round 3 Feature Updates)

1. **Client Reply Update Loop:** Paste a client's follow-up reply to promote open `To be confirmed` brief sections to `Verified` automatically.
2. **Formatted Export (PDF & Markdown):** Download presentation-ready PDF and Markdown brief files alongside one-click clipboard copy.
3. **Email & Chat Thread Cleaner:** Strip email signatures, timestamps, and quoted reply chains automatically before analysis.
4. **Domain Templates & Custom Vague-Word Lists:** Add tailored required-decision templates for Web Apps, Mobile Apps, UI/UX Design, and Marketing scopes, plus user-editable vague-word dictionaries.
