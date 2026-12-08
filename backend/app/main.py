import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.assemble import assemble
from app.groq_client import ENV_PATH, GroqFailure, MissingAPIKey, extract
from app.schemas import AnalysisResponse, AnalyzeRequest

load_dotenv(ENV_PATH, override=False)

app = FastAPI(title="BriefReady")

origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["POST", "GET", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/analyze", response_model=AnalysisResponse)
def analyze(body: AnalyzeRequest):
    text = body.request_text
    if not text or not text.strip():
        raise HTTPException(status_code=400, detail="Paste a project request first.")
    try:
        extracted = extract(text)
    except MissingAPIKey:
        raise HTTPException(status_code=503, detail="GROQ_API_KEY is not configured.") from None
    except GroqFailure:
        raise HTTPException(
            status_code=502,
            detail="The review could not be completed. Try again.",
        ) from None
    return assemble(text, extracted)
