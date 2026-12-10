import re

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
        "The request does not state a deadline. Confirming target dates upfront sets realistic phasing and delivery expectations.",
    ),
    (
        "scope",
        "Scope",
        "The request does not say which pages or deliverables are included.",
        "The request does not say which pages or deliverables are included. Defining exact boundaries prevents scope creep.",
    ),
    (
        "features",
        "Features",
        "The request does not list the features to build.",
        "The request does not list the features to build. Functional scope drives technical effort and schedule.",
    ),
    (
        "content",
        "Content responsibility",
        "The request does not say who provides the content.",
        "The request does not say who provides the content. Clarifying copy and asset ownership prevents launch bottlenecks.",
    ),
    (
        "definition_of_done",
        "Definition of done",
        "The request does not define what done means.",
        "The request does not define what done means. Agreeing on sign-off criteria upfront avoids open-ended revision loops.",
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

VAGUE_BUCKETS: dict[str, set[str]] = {
    "aesthetic": {
        "modern",
        "sleek",
        "clean",
        "beautiful",
        "stunning",
        "elegant",
        "nice",
        "cutting-edge",
        "cutting edge",
        "state-of-the-art",
        "state of the art",
        "innovative",
    },
    "speed": {
        "quickly",
        "fast",
        "asap",
        "as soon as possible",
        "soon",
    },
    "usability": {
        "user-friendly",
        "user friendly",
        "intuitive",
        "easy",
        "seamless",
    },
    "simplicity": {
        "simple",
    },
    "engineering": {
        "scalable",
        "robust",
        "dynamic",
        "high-quality",
        "high quality",
    },
}

MONTH_NAMES = (
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
)

CHECKLIST_CATEGORIES = {"outcome", "scope", "features"}
TO_BE_CONFIRMED = "To be confirmed"
STATUS_RANK = {"confirmed": 0, "unclear": 1, "missing": 2}
CATEGORY_RANK = {
    category: index
    for index, category in enumerate(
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
    )
}


def assemble(original: str, raw_items: list[dict]) -> AnalysisResponse:
    reviewed = _gate(original, raw_items)
    reviewed = _add_vague_items(original, reviewed)
    reviewed = _dedupe_unclear(reviewed)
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
        questions=_questions(original, reviewed, items),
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
        summary = _clean_dashes((raw.get("summary") or "").strip())
        custom_q = _clean_dashes((raw.get("question") or "").strip())
        custom_reason = _clean_dashes((raw.get("question_reason") or "").strip())

        if status == "missing":
            key = ("missing", category)
            if key in seen:
                continue
            seen.add(key)
            kept.append(
                _item(
                    category,
                    label,
                    "missing",
                    f"The request does not settle {label.lower()}.",
                    None,
                    None,
                    None,
                    custom_q,
                    custom_reason,
                )
            )
            continue

        located = locate_quote(original, quote)
        if located is None:
            continue
        start, end, exact = located
        if not quote_is_precise(original, exact):
            continue

        if status == "confirmed" and contains_vague(exact) and not concrete_residue(exact):
            inner_spans = find_vague_spans(exact)
            if inner_spans:
                for sub_start, sub_end, sub_quote in inner_spans:
                    abs_start = start + sub_start
                    abs_end = start + sub_end
                    key = ("unclear", "other", abs_start, abs_end)
                    if key in seen:
                        continue
                    seen.add(key)
                    kept.append(
                        _item(
                            "other",
                            "Vague wording",
                            "unclear",
                            f'"{sub_quote}" needs concrete criteria from the client.',
                            sub_quote,
                            abs_start,
                            abs_end,
                            custom_q if len(inner_spans) == 1 else "",
                            custom_reason if len(inner_spans) == 1 else "",
                        )
                    )
                continue
            status = "unclear"
            summary = f'"{exact}" is too vague to treat as a requirement.'
        elif status == "confirmed":
            if not summary or summary not in original:
                summary = exact
        else:
            summary = f'"{exact}" needs concrete criteria from the client.'

        key = (status, category, start, end)
        if key in seen:
            continue
        seen.add(key)
        kept.append(
            _item(category, label, status, summary, exact, start, end, custom_q, custom_reason)
        )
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
                f'"{quote}" needs concrete criteria from the client.',
                quote,
                start,
                end,
            )
        )
    return items


def _dedupe_unclear(items: list[dict]) -> list[dict]:
    unclear = [
        item
        for item in items
        if item["status"] == "unclear"
        and item["quote_start"] is not None
        and item["quote_end"] is not None
    ]
    unclear.sort(key=lambda i: (i["quote_end"] - i["quote_start"], i["quote_start"]))
    kept_unclear: list[dict] = []
    for candidate in unclear:
        c_start, c_end = candidate["quote_start"], candidate["quote_end"]
        if any(
            spans_overlap(c_start, c_end, existing["quote_start"], existing["quote_end"])
            for existing in kept_unclear
        ):
            continue
        kept_unclear.append(candidate)

    kept_ids = {id(item) for item in kept_unclear}
    return [
        item
        for item in items
        if item["status"] != "unclear"
        or item["quote_start"] is None
        or id(item) in kept_ids
    ]


def _ensure_required(items: list[dict]) -> list[dict]:
    confirmed = {item["category"] for item in items if item["status"] == "confirmed"}
    for category, label, summary, _reason in REQUIRED:
        if category in confirmed:
            items = [
                item
                for item in items
                if not (item["status"] == "missing" and item["category"] == category)
            ]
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


def _questions(
    original: str, reviewed_dicts: list[dict], items: list[ReviewItem]
) -> list[Question]:
    questions: list[Question] = []
    confirmed_by_cat: dict[str, list[str]] = {}
    for item in items:
        if item.status == "confirmed":
            val = _confirmed_text(item).strip()
            if val:
                confirmed_by_cat.setdefault(item.category, []).append(val)

    missing_dicts = {
        d["category"]: d for d in reviewed_dicts if d["status"] == "missing"
    }

    priority = 1
    for category, _label, _short_summary, default_reason in REQUIRED:
        if category not in missing_dicts:
            continue
        raw_d = missing_dicts[category]
        custom_q = raw_d.get("_question", "")
        custom_r = raw_d.get("_question_reason", "")

        if _custom_question_is_safe(original, custom_q):
            text = custom_q
        else:
            text = _compose_missing_question(category, confirmed_by_cat)

        if custom_r and 15 <= len(custom_r) <= 200 and _text_facts_grounded(original, custom_r):
            reason = f"{_short_summary} {custom_r}" if _short_summary.lower() not in custom_r.lower() else custom_r
        else:
            reason = default_reason

        questions.append(
            Question(id=f"question-{priority}", priority=priority, text=text, reason=reason)
        )
        priority += 1

    # Group surviving unclear items by semantic bucket so related terms (e.g. "modern" + "sleek")
    # combine into one sharp question instead of repetitive robot questions.
    unclear_dicts = [
        d for d in reviewed_dicts if d["status"] == "unclear" and d.get("quote")
    ]
    bucket_order: list[str] = []
    grouped: dict[str, list[dict]] = {}
    for idx, d in enumerate(unclear_dicts):
        bucket = _vague_bucket(d["quote"], idx)
        if bucket not in grouped:
            bucket_order.append(bucket)
            grouped[bucket] = []
        grouped[bucket].append(d)

    unclear_count = 0
    for bucket in bucket_order:
        if unclear_count >= 5:
            break
        group = grouped[bucket]
        unique_quotes: list[str] = []
        for d in group:
            q_str = d["quote"].strip()
            if not any(q_str.lower() == existing.lower() for existing in unique_quotes):
                unique_quotes.append(q_str)

        if len(group) == 1:
            single = group[0]
            custom_q = single.get("_question", "")
            custom_r = single.get("_question_reason", "")
            if _custom_question_is_safe(original, custom_q, required_quote=unique_quotes[0]):
                q_text = custom_q
                q_reason = (
                    custom_r
                    if (custom_r and 15 <= len(custom_r) <= 200 and _text_facts_grounded(original, custom_r))
                    else _compose_vague_reason(bucket, unique_quotes)
                )
            else:
                q_text = _compose_vague_question(bucket, unique_quotes, confirmed_by_cat)
                q_reason = _compose_vague_reason(bucket, unique_quotes)
        else:
            q_text = _compose_vague_question(bucket, unique_quotes, confirmed_by_cat)
            q_reason = _compose_vague_reason(bucket, unique_quotes)

        questions.append(
            Question(
                id=f"question-{priority}",
                priority=priority,
                text=q_text,
                reason=q_reason,
            )
        )
        priority += 1
        unclear_count += 1

    return questions


def _vague_bucket(quote: str, fallback_idx: int) -> str:
    norm = quote.strip().lower()
    for bucket, words in VAGUE_BUCKETS.items():
        if norm in words:
            return bucket
    for bucket, words in VAGUE_BUCKETS.items():
        if any(word in norm for word in words):
            return bucket
    return f"other_{fallback_idx}"


def _format_quoted_list(quotes: list[str]) -> str:
    wrapped = [f'"{q}"' for q in quotes]
    if len(wrapped) == 1:
        return wrapped[0]
    if len(wrapped) == 2:
        return f"{wrapped[0]} and {wrapped[1]}"
    return ", ".join(wrapped[:-1]) + f", and {wrapped[-1]}"


def _compose_missing_question(category: str, confirmed: dict[str, list[str]]) -> str:
    scope_ref = confirmed.get("scope", [None])[0]
    deadline_ref = confirmed.get("deadline", [None])[0]
    budget_ref = confirmed.get("budget", [None])[0]
    audience_ref = confirmed.get("audience", [None])[0]

    if category == "deadline":
        return (
            "What target launch date or milestone schedule are you aiming for, "
            "and is that timeline tied to an upcoming business event or campaign?"
        )

    if category == "scope":
        context = f" for {audience_ref}" if audience_ref else ""
        return (
            f"Which specific pages, screens, or core deliverables need to be included{context}, "
            "and should we plan for a single release or phased rollout?"
        )

    if category == "features":
        scope_clause = f"Across {scope_ref}, what " if scope_ref else "Beyond layout and static content, what "
        return (
            f"{scope_clause}interactive functionality, forms, booking flows, "
            "or third-party integrations need to work at launch?"
        )

    if category == "content":
        target = f"for {scope_ref}" if scope_ref else "for the build"
        budget_clause = (
            f" within the {budget_ref} budget"
            if budget_ref
            else " in our project scope"
        )
        return (
            f"Will your team provide final copy, photography, and brand assets {target}, "
            f"or should we include copywriting and asset sourcing{budget_clause}?"
        )

    if category == "definition_of_done":
        date_clause = f" ahead of {deadline_ref}" if deadline_ref else ""
        return (
            f"What specific acceptance criteria define final sign-off{date_clause} "
            "(for example: live domain deployment, verified form/email routing, mobile checks, and team handoff)?"
        )

    return "Could you clarify your expectations and requirements for this area?"


def _compose_vague_question(
    bucket: str, quotes: list[str], confirmed: dict[str, list[str]]
) -> str:
    cited = _format_quoted_list(quotes)
    audience_ref = confirmed.get("audience", [None])[0]
    deadline_ref = confirmed.get("deadline", [None])[0]
    context_for = f" for your {audience_ref}" if audience_ref else ""

    if bucket == "aesthetic":
        return (
            f"You described the visual direction{context_for} as {cited}. Could you share 2-3 reference websites "
            "you admire, along with any brand colors, typography, or layout styles we should follow or avoid?"
        )

    if bucket == "speed":
        if deadline_ref:
            return (
                f"Alongside the {deadline_ref} target, you mentioned moving {cited}. Do you need an earlier "
                "preview or priority milestone live before the full launch?"
            )
        return (
            f"Since you mentioned needing this {cited}, would you be open to launching a lean phase-1 "
            "version first so your highest-priority pages go live sooner while secondary items follow?"
        )

    if bucket == "usability":
        return (
            f"To make sure the experience feels {cited}{context_for}, what is the #1 action visitors must complete "
            "effortlessly (e.g., booking or inquiring in under two clicks on mobile), and are there accessibility requirements?"
        )

    if bucket == "simplicity":
        return (
            f"When you say {cited}, are you aiming for a lean single-purpose scope with minimal custom features, "
            "or a stripped-back visual layout that keeps navigation focused?"
        )

    if bucket == "engineering":
        return (
            f"Regarding {cited}, what expected traffic volume, future page/feature expansion, "
            "or performance benchmarks should we engineer for over the next 12-24 months?"
        )

    return (
        f"To make sure we interpret {cited} the same way, what concrete outcome, reference example, "
        "or measurable benchmark would make that successful for you?"
    )


def _compose_vague_reason(bucket: str, quotes: list[str]) -> str:
    cited = _format_quoted_list(quotes)
    if bucket == "aesthetic":
        return f"Translates subjective style wording ({cited}) into concrete visual references before design starts."
    if bucket == "speed":
        return f"Replaces relative urgency ({cited}) with an actionable calendar date or phased milestone."
    if bucket == "usability":
        return f"Turns subjective UX goals ({cited}) into testable user-flow priorities."
    if bucket == "simplicity":
        return f"Clarifies whether {cited} refers to reduced feature scope or minimalist visual styling."
    if bucket == "engineering":
        return f"Defines concrete technical and growth targets behind {cited} so architecture isn't over- or under-built."
    return f"Converts ambiguous phrasing ({cited}) into an objective requirement."


def _custom_question_is_safe(
    original: str, question: str, required_quote: str | None = None
) -> bool:
    q = question.strip()
    if len(q) < 32 or len(q) > 320 or not q.endswith("?"):
        return False
    low = q.lower()
    if "what should we treat" in low:
        return False
    if required_quote and required_quote.lower() not in low:
        return False
    return _text_facts_grounded(original, q)


def _text_facts_grounded(original: str, candidate: str) -> bool:
    orig_low = original.lower()
    # Reject any dollar/currency amounts that do not appear in the original paste
    for money in re.findall(r"[$€£₹]\s?\d[\d,.]*", candidate):
        digits = re.sub(r"[^\d]", "", money)
        if digits and digits not in re.sub(r"[^\d]", "", original):
            return False
    # Reject 4-digit years not in original (allow "12-24" style general horizon numbers)
    for year in re.findall(r"\b20\d{2}\b", candidate):
        if year not in original:
            return False
    # Reject month names not in original
    for month in MONTH_NAMES:
        if re.search(rf"\b{month}\b", candidate.lower()) and month not in orig_low:
            return False
    # Reject explicit "N-page" claims not in original
    for npage in re.findall(r"\b(\d+)-page\b", candidate.lower()):
        if f"{npage}-page" not in orig_low:
            return False
    return True


def _clean_dashes(text: str) -> str:
    if not text:
        return text
    cleaned = text.replace("\u2013", "-")
    cleaned = re.sub(r"\s*\u2014\s*", ", ", cleaned)
    return cleaned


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


def _item(
    category,
    label,
    status,
    summary,
    quote,
    start,
    end,
    custom_q: str = "",
    custom_reason: str = "",
) -> dict:
    return {
        "category": category,
        "label": label,
        "status": status,
        "summary": summary,
        "quote": quote,
        "quote_start": start,
        "quote_end": end,
        "_question": custom_q,
        "_question_reason": custom_reason,
    }
