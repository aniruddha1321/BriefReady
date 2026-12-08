from app.schemas import (
    AnalysisResponse,
    Brief,
    BriefSection,
    ChecklistItem,
    Question,
    ReviewItem,
)
from app.validate import (
    concrete_residue,
    contains_vague,
    find_vague_spans,
    locate_quote,
    quote_is_precise,
    spans_overlap,
)

REQUIRED = (
    (
        "deadline",
        "Deadline",
        "The request does not state a deadline.",
        "What date or timeframe should this be finished, and what must be ready by then?",
    ),
    (
        "scope",
        "Scope",
        "The request does not say which pages or deliverables are included.",
        "Which pages or deliverables are included, and how many?",
    ),
    (
        "features",
        "Features",
        "The request does not list the features to build.",
        "Which features must be included?",
    ),
    (
        "content",
        "Content responsibility",
        "The request does not say who provides the content.",
        "Who will provide the copy, images, and other content?",
    ),
    (
        "definition_of_done",
        "Definition of done",
        "The request does not define what done means.",
        "What does done mean for this project, and how will you accept it?",
    ),
)

SECTIONS = (
    ("outcome", "Project outcome", ("outcome",)),
    ("scope", "Deliverables", ("scope",)),
    ("features", "Features", ("features",)),
    ("content", "Content and responsibilities", ("content",)),
    ("deadline", "Timeline", ("deadline",)),
    ("definition_of_done", "Definition of done", ("definition_of_done",)),
    ("constraints", "Constraints", ("constraints", "audience", "budget", "tech")),
)

CHECKLIST_CATEGORIES = {"outcome", "scope", "features"}
TO_BE_CONFIRMED = "To be confirmed"
STATUS_RANK = {"confirmed": 0, "unclear": 1, "missing": 2}
CATEGORY_RANK = {category: index for index, category in enumerate(
    [
        "deadline",
        "scope",
        "features",
        "content",
        "definition_of_done",
        "outcome",
        "constraints",
        "audience",
        "budget",
        "tech",
        "other",
    ]
)}


def assemble(original: str, raw_items: list[dict]) -> AnalysisResponse:
    reviewed = _gate(original, raw_items)
    reviewed = _add_vague_items(original, reviewed)
    reviewed = _ensure_required(reviewed)
    reviewed = _sort_items(reviewed)
    for index, item in enumerate(reviewed, start=1):
        item["id"] = f"item-{index}"

    items = [ReviewItem.model_validate(item) for item in reviewed]
    return AnalysisResponse(
        original=original,
        items=items,
        brief=Brief(sections=_sections(items)),
        checklist=_checklist(items),
        questions=_questions(items),
    )


def _gate(original: str, raw_items: list[dict]) -> list[dict]:
    kept: list[dict] = []
    seen: set[tuple] = set()
    for raw in raw_items:
        status = raw.get("status")
        if status not in STATUS_RANK:
            continue
        category = raw.get("category") or "other"
        label = (raw.get("label") or category.replace("_", " ").title()).strip()
        quote = raw.get("quote") or ""
        summary = (raw.get("summary") or "").strip()

        if status == "missing":
            key = ("missing", category)
            if key in seen:
                continue
            seen.add(key)
            kept.append(_item(category, label, "missing", f"The request does not settle {label.lower()}.", None, None, None))
            continue

        located = locate_quote(original, quote)
        if located is None:
            continue
        start, end, exact = located
        if not quote_is_precise(original, exact):
            continue
        if status == "confirmed" and contains_vague(exact) and not concrete_residue(exact):
            status = "unclear"
            summary = f'"{exact}" is too vague to treat as a requirement.'
        elif status == "confirmed":
            if not summary or summary not in original:
                summary = exact
        else:
            summary = f'"{exact}" needs the client to say what it means.'

        key = (status, category, start, end)
        if key in seen:
            continue
        seen.add(key)
        kept.append(_item(category, label, status, summary, exact, start, end))
    return kept


def _add_vague_items(original: str, items: list[dict]) -> list[dict]:
    occupied = [
        (item["quote_start"], item["quote_end"])
        for item in items
        if item["status"] == "unclear"
        and item["quote_start"] is not None
        and item["quote_end"] is not None
    ]
    for start, end, quote in find_vague_spans(original):
        if any(spans_overlap(start, end, left, right) for left, right in occupied):
            continue
        occupied.append((start, end))
        items.append(
            _item(
                "other",
                "Vague wording",
                "unclear",
                f'"{quote}" needs the client to say what it means.',
                quote,
                start,
                end,
            )
        )
    return items


def _ensure_required(items: list[dict]) -> list[dict]:
    confirmed = {item["category"] for item in items if item["status"] == "confirmed"}
    for category, label, summary, _question in REQUIRED:
        if category in confirmed:
            items = [item for item in items if not (item["status"] == "missing" and item["category"] == category)]
            continue
        if any(item["status"] == "missing" and item["category"] == category for item in items):
            for item in items:
                if item["status"] == "missing" and item["category"] == category:
                    item["label"] = label
                    item["summary"] = summary
            continue
        items.append(_item(category, label, "missing", summary, None, None, None))
    return items


def _sections(items: list[ReviewItem]) -> list[BriefSection]:
    sections = []
    for section_id, heading, categories in SECTIONS:
        lines = [
            _confirmed_text(item)
            for item in items
            if item.status == "confirmed" and item.category in categories
        ]
        body = "\n".join(line for line in lines if line) or TO_BE_CONFIRMED
        sections.append(BriefSection(id=section_id, heading=heading, body=body))
    return sections


def _checklist(items: list[ReviewItem]) -> list[ChecklistItem]:
    lines = []
    index = 1
    for item in items:
        if item.status != "confirmed" or item.category not in CHECKLIST_CATEGORIES:
            continue
        text = _confirmed_text(item)
        if not text:
            continue
        lines.append(ChecklistItem(id=f"check-{index}", text=text, done=False))
        index += 1
    return lines


def _questions(items: list[ReviewItem]) -> list[Question]:
    questions: list[Question] = []
    missing = {item.category: item for item in items if item.status == "missing"}
    priority = 1
    for category, _label, reason, text in REQUIRED:
        if category not in missing:
            continue
        questions.append(Question(id=f"question-{priority}", priority=priority, text=text, reason=reason))
        priority += 1

    unclear_count = 0
    for item in items:
        if item.status != "unclear" or not item.quote or unclear_count >= 6:
            continue
        questions.append(
            Question(
                id=f"question-{priority}",
                priority=priority,
                text=f'What should we treat "{item.quote}" as meaning?',
                reason="This wording is too vague to use as a requirement.",
            )
        )
        priority += 1
        unclear_count += 1
    return questions


def _confirmed_text(item: ReviewItem) -> str:
    if item.summary and item.quote and (item.summary == item.quote or item.summary in item.quote):
        return item.summary
    return item.quote or ""


def _sort_items(items: list[dict]) -> list[dict]:
    return sorted(
        items,
        key=lambda item: (
            STATUS_RANK.get(item["status"], 9),
            CATEGORY_RANK.get(item["category"], 99),
            item["quote_start"] if item["quote_start"] is not None else 10**9,
        ),
    )


def _item(category, label, status, summary, quote, start, end) -> dict:
    return {
        "category": category,
        "label": label,
        "status": status,
        "summary": summary,
        "quote": quote,
        "quote_start": start,
        "quote_end": end,
    }
