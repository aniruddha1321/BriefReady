from typing import Literal

from pydantic import BaseModel, Field


Status = Literal["confirmed", "unclear", "missing"]

CATEGORIES = (
    "outcome",
    "scope",
    "features",
    "content",
    "deadline",
    "definition_of_done",
    "constraints",
    "audience",
    "budget",
    "tech",
    "other",
)


class AnalyzeRequest(BaseModel):
    request_text: str


class ExtractionItem(BaseModel):
    category: str
    label: str
    status: Status
    summary: str = ""
    quote: str = ""
    question: str = ""
    question_reason: str = ""


class Extraction(BaseModel):
    items: list[ExtractionItem] = Field(default_factory=list)


class ReviewItem(BaseModel):
    id: str
    category: str
    label: str
    status: Status
    summary: str
    quote: str | None = None
    quote_start: int | None = None
    quote_end: int | None = None


class BriefSection(BaseModel):
    id: str
    heading: str
    body: str


class Brief(BaseModel):
    sections: list[BriefSection]


class ChecklistItem(BaseModel):
    id: str
    text: str
    done: bool = False


class Question(BaseModel):
    id: str
    priority: int
    text: str
    reason: str


class AnalysisResponse(BaseModel):
    original: str
    items: list[ReviewItem]
    brief: Brief
    checklist: list[ChecklistItem]
    questions: list[Question]
