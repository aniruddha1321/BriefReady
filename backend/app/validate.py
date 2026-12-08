import re

VAGUE_PHRASES = (
    "as soon as possible",
    "cutting-edge",
    "cutting edge",
    "high-quality",
    "high quality",
    "state-of-the-art",
    "state of the art",
    "user-friendly",
    "user friendly",
    "modern",
    "simple",
    "sleek",
    "quickly",
    "fast",
    "asap",
    "soon",
    "nice",
    "easy",
    "robust",
    "scalable",
    "beautiful",
    "intuitive",
    "seamless",
    "stunning",
    "elegant",
    "clean",
    "innovative",
    "dynamic",
)

STOPWORDS = {
    "a",
    "an",
    "the",
    "and",
    "or",
    "to",
    "of",
    "for",
    "with",
    "build",
    "make",
    "create",
    "need",
    "want",
    "please",
    "me",
    "my",
    "our",
    "we",
    "you",
    "that",
    "this",
    "is",
    "be",
    "on",
    "in",
    "by",
    "it",
    "its",
    "from",
    "into",
    "your",
    "can",
    "could",
    "would",
    "should",
    "just",
    "really",
    "very",
    "some",
    "any",
}

GENERIC_NOUNS = {
    "website",
    "site",
    "webpage",
    "web",
    "app",
    "application",
    "project",
    "work",
    "solution",
    "platform",
    "product",
    "system",
    "thing",
    "experience",
    "page",
    "pages",
}

MAX_QUOTE_LENGTH = 400


def locate_quote(text: str, quote: str) -> tuple[int, int, str] | None:
    if not quote:
        return None
    idx = text.find(quote)
    if idx >= 0:
        return idx, idx + len(quote), quote
    stripped = quote.strip()
    if stripped and stripped != quote:
        idx = text.find(stripped)
        if idx >= 0:
            return idx, idx + len(stripped), stripped
    return None


def concrete_residue(quote: str) -> str:
    cleaned = quote
    for phrase in sorted(VAGUE_PHRASES, key=len, reverse=True):
        cleaned = re.sub(re.escape(phrase), " ", cleaned, flags=re.IGNORECASE)
    words = re.findall(r"[A-Za-z0-9][A-Za-z0-9+./-]*", cleaned)
    kept = [
        word
        for word in words
        if word.lower() not in STOPWORDS and word.lower() not in GENERIC_NOUNS
    ]
    return " ".join(kept)


def contains_vague(quote: str) -> bool:
    return find_vague_spans(quote) != []


def find_vague_spans(text: str) -> list[tuple[int, int, str]]:
    occupied: list[tuple[int, int]] = []
    found: list[tuple[int, int, str]] = []
    for phrase in sorted(VAGUE_PHRASES, key=len, reverse=True):
        pattern = re.compile(rf"(?<!\w){re.escape(phrase)}(?!\w)", flags=re.IGNORECASE)
        for match in pattern.finditer(text):
            span = (match.start(), match.end())
            if any(span[0] < end and start < span[1] for start, end in occupied):
                continue
            occupied.append(span)
            found.append((match.start(), match.end(), text[match.start() : match.end()]))
    found.sort(key=lambda item: item[0])
    return found


def quote_is_precise(text: str, quote: str) -> bool:
    if not quote or len(quote) > MAX_QUOTE_LENGTH:
        return False
    if quote.strip() == text.strip() and len(text.strip()) > 80:
        return False
    return True


def spans_overlap(start: int, end: int, other_start: int, other_end: int) -> bool:
    return start < other_end and other_start < end
