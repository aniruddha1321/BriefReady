# BriefReady

Paste a project request and get a draft brief. BriefReady quotes the original message, labels each point as confirmed, unclear, or missing, and drafts a checklist and client questions from confirmed details only. Anything the request does not settle stays **To be confirmed**.

Groq reads the paste. The server keeps a confirmed or unclear point only when its quote is an exact slice of that paste.

## Run the API

From `backend`:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

Put your key in `backend/.env`:

```
GROQ_API_KEY=your-key
GROQ_MODEL=openai/gpt-oss-20b
```

```powershell
uvicorn app.main:app --reload --port 8000
```

## Run the site

From `frontend`:

```powershell
npm install
npm run dev
```

Open http://127.0.0.1:5173. The dev server proxies `/api` to the API on port 8000.

## Tests

From `backend`, with the virtual environment active:

```powershell
python -m pytest
```

The tests do not call Groq. They check that invented quotes are dropped, a vague request confirms nothing, and a specific request keeps only phrases that appear in the paste.
