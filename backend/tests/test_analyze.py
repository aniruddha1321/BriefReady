from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.assemble import assemble
from app.groq_client import GroqFailure, extract
from app.main import app

VAGUE = "Build a modern website quickly"
SPECIFIC = (
    "Please build a 5-page site with Home, About, Services, Work, and Contact. "
    "Include a contact form. I will supply all copy and photos. "
    "We need it live by 30 April 2026. "
    "Done means the five pages are on the staging URL and the form sends email to me."
)


def _section(result, section_id: str) -> str:
    return next(section.body for section in result.brief.sections if section.id == section_id)


def test_invented_quotes_are_dropped_and_real_slices_kept():
    text = "Build a 5-page site by 12 March."
    result = assemble(
        text,
        [
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "about ten pages",
                "quote": "5-page",
            },
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "ten pages",
                "quote": "ten pages",
            },
            {
                "category": "deadline",
                "label": "Deadline",
                "status": "confirmed",
                "summary": "sometime next month",
                "quote": "12 March",
            },
        ],
    )

    confirmed = [item for item in result.items if item.status == "confirmed"]
    quotes = [item.quote for item in confirmed]
    assert "5-page" in quotes
    assert "12 March" in quotes
    assert "ten pages" not in quotes

    for item in confirmed:
        assert item.quote is not None
        assert text[item.quote_start : item.quote_end] == item.quote
        assert item.summary in text

    assert "5-page" in _section(result, "scope")
    assert "12 March" in _section(result, "deadline")
    assert "ten pages" not in _section(result, "scope")
    assert "To be confirmed" == _section(result, "features")


def test_vague_request_confirms_nothing_and_asks_for_the_open_decisions():
    result = assemble(
        VAGUE,
        [
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "A five-page marketing site",
                "quote": "five-page marketing site",
            },
            {
                "category": "outcome",
                "label": "Outcome",
                "status": "confirmed",
                "summary": "A modern website",
                "quote": "modern website",
            },
            {
                "category": "deadline",
                "label": "Deadline",
                "status": "confirmed",
                "summary": "Next week",
                "quote": "next week",
            },
        ],
    )

    assert [item for item in result.items if item.status == "confirmed"] == []
    assert result.checklist == []
    assert {section.body for section in result.brief.sections} == {"To be confirmed"}

    reasons = [question.reason for question in result.questions]
    assert any(r.startswith("The request does not state a deadline.") for r in reasons)
    assert any(
        r.startswith("The request does not say which pages or deliverables are included.")
        for r in reasons
    )
    assert any(r.startswith("The request does not list the features to build.") for r in reasons)
    assert any(r.startswith("The request does not say who provides the content.") for r in reasons)
    assert any(r.startswith("The request does not define what done means.") for r in reasons)
    assert any("modern" in question.text for question in result.questions)
    assert any("quickly" in question.text for question in result.questions)
    assert all("what should we treat" not in question.text.lower() for question in result.questions)

    deadline = next(question for question in result.questions if "deadline" in question.reason)
    modern = next(question for question in result.questions if "modern" in question.text)
    assert deadline.priority < modern.priority

    for item in result.items:
        if item.status == "missing":
            assert item.quote is None
        else:
            assert item.quote is not None
            assert VAGUE[item.quote_start : item.quote_end] == item.quote


def test_specific_request_keeps_only_quoted_details():
    result = assemble(
        SPECIFIC,
        [
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "5-page site with Home, About, Services, Work, and Contact",
                "quote": "5-page site with Home, About, Services, Work, and Contact",
            },
            {
                "category": "features",
                "label": "Contact form",
                "status": "confirmed",
                "summary": "Include a contact form",
                "quote": "Include a contact form",
            },
            {
                "category": "content",
                "label": "Content",
                "status": "confirmed",
                "summary": "The studio will write the copy",
                "quote": "I will supply all copy and photos",
            },
            {
                "category": "deadline",
                "label": "Deadline",
                "status": "confirmed",
                "summary": "as soon as possible",
                "quote": "30 April 2026",
            },
            {
                "category": "definition_of_done",
                "label": "Done",
                "status": "confirmed",
                "summary": "Done means the five pages are on the staging URL and the form sends email to me.",
                "quote": "Done means the five pages are on the staging URL and the form sends email to me.",
            },
            {
                "category": "budget",
                "label": "Budget",
                "status": "confirmed",
                "summary": "Budget is $2000",
                "quote": "$2000",
            },
        ],
    )

    assert "Home, About, Services, Work, and Contact" in _section(result, "scope")
    assert "Include a contact form" in _section(result, "features")
    assert "I will supply all copy and photos" in _section(result, "content")
    assert "30 April 2026" in _section(result, "deadline")
    assert "staging URL" in _section(result, "definition_of_done")
    assert _section(result, "constraints") == "To be confirmed"
    assert "$2000" not in _section(result, "constraints")
    assert "as soon as possible" not in _section(result, "deadline")
    assert "The studio will write the copy" not in _section(result, "content")

    checklist = [item.text for item in result.checklist]
    assert any("Home, About" in line for line in checklist)
    assert any("contact form" in line for line in checklist)
    assert all("$2000" not in line for line in checklist)

    assert not any("deadline" in question.reason for question in result.questions)
    assert not any("content" in question.reason for question in result.questions)


def test_blank_request_is_rejected(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    client = TestClient(app)
    response = client.post("/api/analyze", json={"request_text": "   "})
    assert response.status_code == 400
    assert response.json()["detail"] == "Paste a project request first."


def test_missing_api_key_returns_503(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "")
    client = TestClient(app)
    response = client.post("/api/analyze", json={"request_text": VAGUE})
    assert response.status_code == 503


def test_groq_failure_returns_502_without_a_brief(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")

    def fail(_text):
        raise GroqFailure("down")

    monkeypatch.setattr("app.main.extract", fail)
    client = TestClient(app)
    response = client.post("/api/analyze", json={"request_text": VAGUE})
    assert response.status_code == 502
    assert "brief" not in response.json()


def test_health_and_analyze_success(monkeypatch):
    monkeypatch.setattr(
        "app.main.extract",
        lambda _text: [
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "5-page site",
                "quote": "5-page site",
            }
        ],
    )
    client = TestClient(app)
    assert client.get("/api/health").json() == {"status": "ok"}

    response = client.post("/api/analyze", json={"request_text": "Build a modern 5-page site"})
    assert response.status_code == 200
    data = response.json()
    assert data["original"] == "Build a modern 5-page site"
    assert any(item["status"] == "confirmed" and item["quote"] == "5-page site" for item in data["items"])
    assert any(item["status"] == "unclear" and item["quote"] == "modern" for item in data["items"])


def test_vague_word_inside_confirmed_quote_still_flagged():
    text = "Build a modern 5-page website quickly"
    result = assemble(
        text,
        [
            {
                "category": "scope",
                "label": "Scope",
                "status": "confirmed",
                "summary": "modern 5-page website",
                "quote": "modern 5-page website",
            }
        ],
    )
    unclear_quotes = [item.quote for item in result.items if item.status == "unclear"]
    assert "modern" in unclear_quotes
    assert "quickly" in unclear_quotes


def test_groq_fallback_and_invalid_json(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    calls = []

    class FakeCompletions:
        def create(self, **kwargs):
            calls.append(kwargs)
            if kwargs["response_format"]["type"] == "json_schema":
                raise RuntimeError("schema unsupported")
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content='{"items": [{"category": "pages", "label": "Pages", "status": "confirmed", "summary": "3 pages", "quote": "3 pages"}]}'
                        )
                    )
                ]
            )

    monkeypatch.setattr(
        "app.groq_client.Groq",
        lambda api_key: SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions())),
    )

    items = extract("Build 3 pages")
    assert len(calls) == 2
    assert calls[1]["response_format"] == {"type": "json_object"}
    assert "json" in calls[1]["messages"][0]["content"].lower()
    assert items[0]["category"] == "scope"
    assert items[0]["quote"] == "3 pages"

    class BadJsonCompletions:
        def create(self, **kwargs):
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content="not json at all"))]
            )

    monkeypatch.setattr(
        "app.groq_client.Groq",
        lambda api_key: SimpleNamespace(chat=SimpleNamespace(completions=BadJsonCompletions())),
    )
    client = TestClient(app)
    response = client.post("/api/analyze", json={"request_text": VAGUE})
    assert response.status_code == 502
    assert "brief" not in response.json()


def test_related_vague_terms_combine_and_contextual_questions_stay_grounded():
    dental = (
        "Hi! We need a modern, sleek 5-page website (Home, About, Services, Pricing, and Contact) "
        "for our dental clinic. Please include an appointment request form and an embedded Google Map "
        "on the Contact page. We need this live by 15 May 2026. Budget is capped at $3,500."
    )
    result = assemble(
        dental,
        [
            {
                "category": "scope",
                "label": "Pages",
                "status": "confirmed",
                "summary": "5-page website (Home, About, Services, Pricing, and Contact)",
                "quote": "5-page website (Home, About, Services, Pricing, and Contact)",
            },
            {
                "category": "features",
                "label": "Form",
                "status": "confirmed",
                "summary": "appointment request form",
                "quote": "appointment request form",
            },
            {
                "category": "audience",
                "label": "Audience",
                "status": "confirmed",
                "summary": "dental clinic",
                "quote": "dental clinic",
            },
            {
                "category": "deadline",
                "label": "Deadline",
                "status": "confirmed",
                "summary": "15 May 2026",
                "quote": "15 May 2026",
            },
            {
                "category": "budget",
                "label": "Budget",
                "status": "confirmed",
                "summary": "$3,500",
                "quote": "$3,500",
            },
            {
                "category": "content",
                "label": "Content",
                "status": "missing",
                "summary": "",
                "quote": "",
                "question": "Will your clinic supply copy for the 10-page site within the $9,000 budget?",
            },
        ],
    )

    # Hallucinated "10-page" and "$9,000" custom question is rejected; safe contextual composer weaves real facts
    content_q = next(q for q in result.questions if "content" in q.reason.lower())
    assert "$9,000" not in content_q.text
    assert "10-page" not in content_q.text
    assert "$3,500" in content_q.text
    assert "5-page website" in content_q.text

    # "modern" and "sleek" combine into ONE well-constructed aesthetic question instead of two robot lines
    aesthetic_qs = [q for q in result.questions if "modern" in q.text.lower() or "sleek" in q.text.lower()]
    assert len(aesthetic_qs) == 1
    assert '"modern"' in aesthetic_qs[0].text
    assert '"sleek"' in aesthetic_qs[0].text
