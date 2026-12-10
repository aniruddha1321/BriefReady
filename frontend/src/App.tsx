import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { analyzeRequest } from "./api";
import type { Analysis, ChecklistItem, ClientQuestion, HistoryEntry, ReviewItem } from "./types";

const HISTORY_STORAGE_KEY = "briefready_history_v1";
const MAX_HISTORY_ITEMS = 50;

const CATEGORY_LABEL: Record<string, string> = {
  outcome: "Outcome",
  scope: "Scope",
  features: "Feature",
  content: "Content Owner",
  deadline: "Timeline",
  definition_of_done: "Acceptance",
  constraints: "Constraint",
  audience: "Audience",
  budget: "Budget",
  tech: "Tech Stack",
  other: "Signal",
};

const CATEGORY_TO_SECTION: Record<string, string> = {
  outcome: "outcome",
  scope: "scope",
  features: "features",
  content: "content",
  deadline: "deadline",
  definition_of_done: "definition_of_done",
  constraints: "constraints",
  audience: "constraints",
  budget: "constraints",
  tech: "constraints",
  other: "constraints",
};

type ActiveTab = "brief" | "questions" | "checklist";
type HighlightFilter = "all" | "confirmed" | "unclear";

const EXAMPLE_MESSAGE =
  "Hi! We need a modern, sleek 5-page website (Home, About, Services, Pricing, and Contact) for our dental clinic. Please include an appointment request form and an embedded Google Map on the Contact page. We need this live by 15 May 2026. Budget is capped at $3,500.";

const SERVICES = [
  {
    id: "verify",
    tag: "01 · Evidence Gate",
    title: "Verbatim Quote Verification",
    desc: "Extracts confirmed details from raw emails or chat threads and anchors every claim to an exact highlighted phrase in the client's message, dropping anything the AI tries to invent.",
  },
  {
    id: "vague",
    tag: "02 · Risk Detection",
    title: "Vague-Wording Traps Flagged",
    desc: "Catches subjective words like “modern”, “quickly”, “sleek”, or “ASAP” and separates them from real specs so ambiguous adjectives never become unpaid scope creep.",
  },
  {
    id: "gaps",
    tag: "03 · Scope Audit",
    title: "5-Pillar Missing Decision Check",
    desc: "Audits every request for Scope, Features, Content Ownership, Timeline, and Definition of Done, keeping unsettled fields explicitly marked “To be confirmed”.",
  },
  {
    id: "deliverables",
    tag: "04 · Client-Ready Output",
    title: "Interactive Brief, Questions & Checklist",
    desc: "Builds an editable bento brief, a deliverables checklist, and prioritized follow-up questions with drag-and-drop signal assembly and one-click plain-text copy.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "Step 01",
    title: "Paste Raw Client Inquiry",
    body: "Drop in an unstructured email, WhatsApp message, or discovery note, from one sentence to five paragraphs.",
  },
  {
    step: "Step 02",
    title: "Deterministic Citation Check",
    body: "Our server validates every AI-proposed point against exact character offsets in your paste and audits open gaps.",
  },
  {
    step: "Step 03",
    title: "Refine, Drag & Send Reply",
    body: "Drag extracted signals into open brief slots, tweak your prioritized client questions, and copy in one click.",
  },
];

export default function App() {
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadStoredHistory());
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [requestText, setRequestText] = useState("");
  const [draft, setDraft] = useState<Analysis | null>(null);
  const [view, setView] = useState<"landing" | "workspace">("landing");
  const [activeTab, setActiveTab] = useState<ActiveTab>("brief");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<HighlightFilter>("all");
  const [showInputModal, setShowInputModal] = useState(false);

  const [draggingItem, setDraggingItem] = useState<ReviewItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [reorderDrag, setReorderDrag] = useState<{ kind: "checklist" | "questions"; index: number } | null>(null);
  const [armedRow, setArmedRow] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200);
  }

  // Persist history to localStorage whenever it changes
  useEffect(() => {
    saveStoredHistory(history);
  }, [history]);

  function updateDraft(nextDraft: Analysis) {
    setDraft(nextDraft);
    if (activeHistoryId) {
      setHistory((prev) =>
        prev.map((entry) =>
          entry.id === activeHistoryId
            ? { ...entry, analysis: nextDraft, updatedAt: Date.now() }
            : entry,
        ),
      );
    }
  }

  function openHistoryEntry(entry: HistoryEntry) {
    const firstCited = entry.analysis.items.find((item) => item.quote_start !== null);
    setDraft(entry.analysis);
    setActiveHistoryId(entry.id);
    setFilter("all");
    setSelectedId(firstCited?.id ?? entry.analysis.items[0]?.id ?? null);
    setHistoryOpen(false);
    setConfirmClearAll(false);
    setView("workspace");
  }

  function deleteHistoryEntry(id: string) {
    const remaining = history.filter((entry) => entry.id !== id);
    setHistory(remaining);
    if (activeHistoryId === id) {
      if (remaining.length > 0) {
        const nextEntry = remaining[0];
        const firstCited = nextEntry.analysis.items.find((item) => item.quote_start !== null);
        setDraft(nextEntry.analysis);
        setActiveHistoryId(nextEntry.id);
        setSelectedId(firstCited?.id ?? nextEntry.analysis.items[0]?.id ?? null);
      } else {
        setDraft(null);
        setActiveHistoryId(null);
        setHistoryOpen(false);
        setView("landing");
      }
    }
  }

  function togglePinHistory(id: string) {
    setHistory((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, pinned: !entry.pinned } : entry)),
    );
  }

  function commitRename(id: string) {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      setHistory((prev) =>
        prev.map((entry) => (entry.id === id ? { ...entry, title: trimmed } : entry)),
      );
    }
    setRenamingId(null);
    setRenameDraft("");
  }

  async function onDraft(overrideText?: string) {
    const textToAnalyze = overrideText ?? requestText;
    if (!textToAnalyze.trim()) {
      setFormError("Paste a project request first.");
      return;
    }
    setFormError(null);
    setError(null);
    setLoading(true);
    try {
      const next = await analyzeRequest(textToAnalyze);
      const firstCited = next.items.find((item) => item.quote_start !== null);
      const now = Date.now();
      const newEntry: HistoryEntry = {
        id: `brief-${crypto.randomUUID()}`,
        title: deriveHistoryTitle(next),
        createdAt: now,
        updatedAt: now,
        analysis: next,
      };
      setHistory((prev) => [newEntry, ...prev].slice(0, MAX_HISTORY_ITEMS));
      setActiveHistoryId(newEntry.id);
      setDraft(next);
      setFilter("all");
      setActiveTab("brief");
      setSelectedId(firstCited?.id ?? next.items[0]?.id ?? null);
      setShowInputModal(false);
      setHistoryOpen(false);
      setView("workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The review could not be completed. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function copy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 2000);
    } catch {
      setCopied(null);
      setError("Copy failed. Select the text and copy it manually.");
    }
  }

  function insertItemIntoSection(item: ReviewItem, sectionId: string) {
    if (!draft) return;
    const text = (item.quote ?? item.summary).trim();
    if (!text) return;

    updateDraft({
      ...draft,
      brief: {
        sections: draft.brief.sections.map((sec) => {
          if (sec.id !== sectionId) return sec;
          const current = sec.body.trim();
          const isTbc = !current || current.toLowerCase() === "to be confirmed";
          if (isTbc) {
            return { ...sec, body: text };
          }
          if (current.toLowerCase().includes(text.toLowerCase())) {
            return sec;
          }
          return { ...sec, body: `${sec.body.trimEnd()}\n${text}` };
        }),
      },
    });
    const heading = draft.brief.sections.find((s) => s.id === sectionId)?.heading ?? "Brief";
    notify(`Dropped into ${heading}`);
  }

  function insertItemIntoChecklist(item: ReviewItem) {
    if (!draft) return;
    const text = (item.quote ?? item.label).trim();
    if (!text) return;
    updateDraft({
      ...draft,
      checklist: [...draft.checklist, { id: `check-${crypto.randomUUID()}`, text, done: false }],
    });
    notify("Added to Checklist");
  }

  function insertItemIntoQuestions(item: ReviewItem) {
    if (!draft) return;
    const nextPriority = draft.questions.length + 1;
    let text = "";
    let reason = "";
    if (item.status === "unclear" && item.quote) {
      const qLow = item.quote.toLowerCase();
      if (["modern", "sleek", "clean", "beautiful", "elegant", "stunning", "nice"].includes(qLow)) {
        text = `You described the visual style as "${item.quote}". Could you share 2-3 reference examples you like, along with any brand colors or layout styles we should follow?`;
        reason = `Translates subjective style wording ("${item.quote}") into concrete visual benchmarks.`;
      } else if (["quickly", "fast", "asap", "as soon as possible", "soon"].includes(qLow)) {
        text = `Since you mentioned moving "${item.quote}", would launching a focused phase-1 release first work so core deliverables go live sooner?`;
        reason = `Aligns urgency ("${item.quote}") with realistic milestone phasing.`;
      } else if (["user-friendly", "user friendly", "intuitive", "easy", "seamless"].includes(qLow)) {
        text = `To make sure the experience feels "${item.quote}", what is the #1 user action that must feel effortless on mobile and desktop?`;
        reason = `Turns "${item.quote}" into testable UX priorities.`;
      } else {
        text = `To make sure we align on "${item.quote}", what concrete outcome, reference example, or benchmark would make that successful for you?`;
        reason = `Converts ambiguous phrasing ("${item.quote}") into an objective requirement.`;
      }
    } else if (item.status === "missing") {
      text = `What are your expectations and specific requirements around ${item.label.toLowerCase()} so we can lock scope before kickoff?`;
      reason = item.summary;
    } else {
      const ref = item.quote ?? item.label;
      text = `Regarding "${ref}", are there specific technical requirements, third-party tools, or edge cases we should account for upfront?`;
      reason = "Confirms implementation boundaries around stated scope.";
    }
    const added: ClientQuestion = {
      id: `question-${crypto.randomUUID()}`,
      priority: nextPriority,
      text,
      reason,
    };
    updateDraft({
      ...draft,
      questions: [...draft.questions, added],
    });
    notify("Added to Client Questions");
  }

  function quickAddFromSidebar(item: ReviewItem) {
    if (!draft) return;
    if (activeTab === "checklist") {
      insertItemIntoChecklist(item);
    } else if (activeTab === "questions") {
      insertItemIntoQuestions(item);
    } else {
      const targetSection = CATEGORY_TO_SECTION[item.category] ?? "constraints";
      insertItemIntoSection(item, targetSection);
    }
  }

  function reorderList<T>(list: T[], from: number, to: number): T[] {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
      return list;
    }
    const copyList = [...list];
    const [moved] = copyList.splice(from, 1);
    copyList.splice(to, 0, moved);
    return copyList;
  }

  const selected = draft?.items.find((item) => item.id === selectedId) ?? null;

  const counts = draft
    ? {
      confirmed: draft.items.filter((i) => i.status === "confirmed").length,
      unclear: draft.items.filter((i) => i.status === "unclear").length,
      missing: draft.items.filter((i) => i.status === "missing").length,
    }
    : { confirmed: 0, unclear: 0, missing: 0 };

  const missingItems = draft ? draft.items.filter((item) => item.status === "missing") : [];
  const citedItems = draft
    ? draft.items.filter(
      (item) =>
        item.status !== "missing" &&
        item.quote_start !== null &&
        item.quote_end !== null &&
        item.quote_start >= 0 &&
        item.quote_end > item.quote_start &&
        item.quote_end <= draft.original.length,
    )
    : [];

  const doneCount = draft ? draft.checklist.filter((i) => i.done).length : 0;
  const resolvedSections = draft
    ? draft.brief.sections.filter((s) => {
      const v = s.body.trim().toLowerCase();
      return v !== "" && v !== "to be confirmed";
    }).length
    : 0;
  const totalSections = draft ? draft.brief.sections.length : 7;
  const readinessPct = Math.round((resolvedSections / totalSections) * 100);

  if (!draft || view === "landing") {
    return (
      <div className="landing-backdrop" id="top">
        <div className="landing-glow" />

        {/* Floating Glassmorphic Navbar */}
        <header className="floating-nav-wrap">
          <nav className="floating-nav" aria-label="Primary navigation">
            <a href="#top" className="nav-brand">
              <span className="brand-dot" />
              <span>BriefReady</span>
            </a>

            <div className="nav-links">
              <a href="#analyzer" className="nav-link">
                Analyzer
              </a>
              <a href="#services" className="nav-link">
                Services
              </a>
              <a href="#how-it-works" className="nav-link">
                How it works
              </a>
            </div>

            <div className="nav-cta">
              {history.length > 0 ? (
                <button
                  type="button"
                  className="nav-history-btn"
                  onClick={() => setHistoryOpen((v) => !v)}
                >
                  <HistoryIcon />
                  <span>History ({history.length})</span>
                </button>
              ) : null}
              {draft ? (
                <button type="button" className="nav-action-btn" onClick={() => setView("workspace")}>
                  Resume brief <ArrowIcon />
                </button>
              ) : (
                <a
                  href="#analyzer"
                  className="nav-action-btn"
                  onClick={() => {
                    setRequestText(EXAMPLE_MESSAGE);
                    setFormError(null);
                    window.setTimeout(() => document.getElementById("request")?.focus(), 120);
                  }}
                >
                  Get started <ArrowIcon />
                </a>
              )}
            </div>
          </nav>
        </header>

        {historyOpen ? (
          <div className="modal-backdrop" onClick={() => setHistoryOpen(false)}>
            <div className="landing-history-drawer" onClick={(e) => e.stopPropagation()}>
              <HistoryListView
                history={history}
                activeId={activeHistoryId}
                search={historySearch}
                onSearchChange={setHistorySearch}
                renamingId={renamingId}
                renameDraft={renameDraft}
                onStartRename={(entry) => {
                  setRenamingId(entry.id);
                  setRenameDraft(entry.title);
                }}
                onRenameChange={setRenameDraft}
                onCommitRename={commitRename}
                onCancelRename={() => {
                  setRenamingId(null);
                  setRenameDraft("");
                }}
                onSelect={openHistoryEntry}
                onTogglePin={togglePinHistory}
                onDelete={deleteHistoryEntry}
                confirmClearAll={confirmClearAll}
                onClearAll={() => {
                  if (!confirmClearAll) {
                    setConfirmClearAll(true);
                    return;
                  }
                  setHistory([]);
                  setDraft(null);
                  setActiveHistoryId(null);
                  setConfirmClearAll(false);
                  setHistoryOpen(false);
                }}
                onClose={() => setHistoryOpen(false)}
              />
            </div>
          </div>
        ) : null}

        <div className="landing-shell" id="analyzer">
          <div className="brand-pill">
            <span className="brand-dot" />
            Citation-Verified Scope Intake
          </div>

          <h1>Turn raw client messages into a brief you can defend.</h1>
          <p className="landing-lead">
            Every confirmed requirement is anchored to an exact quote. Vague words and missing decisions become clear
            follow-up questions, never invented facts.
          </p>

          <form
            className="composer-card"
            onSubmit={(event) => {
              event.preventDefault();
              void onDraft();
            }}
          >
            <div className="composer-top">
              <label htmlFor="request">Client message</label>
              <div className="composer-tools">
                {requestText.trim() ? (
                  <span className="word-counter">
                    {requestText.trim().split(/\s+/).length} words
                  </span>
                ) : null}
                <button
                  type="button"
                  className="tool-chip"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) {
                        setRequestText(clip);
                        setFormError(null);
                        document.getElementById("request")?.focus();
                      }
                    } catch {
                      document.getElementById("request")?.focus();
                    }
                  }}
                >
                  <PasteIcon /> Paste
                </button>
                <button
                  type="button"
                  className="tool-chip"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadIcon /> Import .txt
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.eml"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") {
                        setRequestText(reader.result);
                        setFormError(null);
                      }
                    };
                    reader.readAsText(file);
                    event.target.value = "";
                  }}
                />
                {requestText ? (
                  <button
                    type="button"
                    className="tool-chip tool-clear"
                    onClick={() => {
                      setRequestText("");
                      setFormError(null);
                      document.getElementById("request")?.focus();
                    }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>

            <textarea
              id="request"
              value={requestText}
              onChange={(event) => {
                const value = event.target.value;
                setRequestText(value);
                if (formError && value.trim()) {
                  setFormError(null);
                }
              }}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !loading) {
                  event.preventDefault();
                  void onDraft();
                }
              }}
              placeholder="Paste the email, Slack message, or project inquiry you received…"
              rows={6}
            />

            {formError ? <p className="form-error">{formError}</p> : null}
            {error ? (
              <p className="banner" role="alert">
                {error}
              </p>
            ) : null}

            <div className="composer-bar">
              <div className="composer-meta">
                <span className="meta-outputs">Generates Brief, Questions &amp; Checklist</span>
                <span className="meta-sep">·</span>
                <span className="meta-shortcut">
                  <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to run
                </span>
              </div>

              <button type="submit" className="cta-btn" disabled={loading}>
                {loading ? (
                  <>
                    <span className="spinner" /> Analyzing…
                  </>
                ) : (
                  <>
                    Draft brief <ArrowIcon />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Services / What BriefReady Does Section */}
        <section className="services-section" id="services">
          <div className="section-head">
            <span className="section-eyebrow">Services &amp; Capabilities</span>
            <h2>What BriefReady actually does</h2>
            <p>
              Standard AI tools guess missing requirements to sound helpful. BriefReady acts as a strict scope filter
              between a messy first inquiry and your project kickoff.
            </p>
          </div>

          <div className="services-grid">
            {SERVICES.map((srv) => (
              <article key={srv.id} className="service-card">
                <div className="service-card-top">
                  <span className="service-icon">
                    <ServiceIcon id={srv.id} />
                  </span>
                  <span className="service-tag">{srv.tag}</span>
                </div>
                <h3>{srv.title}</h3>
                <p>{srv.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* How It Works Section */}
        <section className="workflow-section" id="how-it-works">
          <div className="section-head">
            <span className="section-eyebrow">Workflow</span>
            <h2>From vague inquiry to clear reply in seconds</h2>
          </div>

          <div className="workflow-grid">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="workflow-card">
                <span className="workflow-step">{item.step}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
            ))}
          </div>

          <div className="landing-bottom-cta">
            <a
              href="#analyzer"
              className="preset-chip"
              onClick={() => window.setTimeout(() => document.getElementById("request")?.focus(), 120)}
            >
              ↑ Back to Analyzer
            </a>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="studio-layout">
      {/* Spacious Inline-Highlighted Source Sidebar */}
      <aside className="dark-sidebar">
        <div className="sidebar-top">
          <button
            type="button"
            className="sidebar-brand-btn"
            title="Back to home & services"
            onClick={() => setView("landing")}
          >
            <span className="brand-dot" />
            <span>BriefReady</span>
          </button>
          <button
            type="button"
            className="sidebar-new-btn"
            onClick={() => {
              setRequestText("");
              setFormError(null);
              setShowInputModal(true);
            }}
          >
            <PlusIcon /> New paste
          </button>
        </div>

        {historyOpen ? (
          <div className="sidebar-history-stage">
            <HistoryListView
              history={history}
              activeId={activeHistoryId}
              search={historySearch}
              onSearchChange={setHistorySearch}
              renamingId={renamingId}
              renameDraft={renameDraft}
              onStartRename={(entry) => {
                setRenamingId(entry.id);
                setRenameDraft(entry.title);
              }}
              onRenameChange={setRenameDraft}
              onCommitRename={commitRename}
              onCancelRename={() => {
                setRenamingId(null);
                setRenameDraft("");
              }}
              onSelect={openHistoryEntry}
              onTogglePin={togglePinHistory}
              onDelete={deleteHistoryEntry}
              confirmClearAll={confirmClearAll}
              onClearAll={() => {
                if (!confirmClearAll) {
                  setConfirmClearAll(true);
                  return;
                }
                setHistory([]);
                setDraft(null);
                setActiveHistoryId(null);
                setConfirmClearAll(false);
                setHistoryOpen(false);
                setView("landing");
              }}
              onClose={() => setHistoryOpen(false)}
            />
          </div>
        ) : (
          <div className="sidebar-scroll">
            <div className="source-stage">
              <div className="source-head">
                <span className="sidebar-eyebrow">Client Message</span>
                <div className="hl-legend" role="tablist" aria-label="Highlight filter">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "all"}
                    className={filter === "all" ? "legend-pill active" : "legend-pill"}
                    onClick={() => setFilter("all")}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "confirmed"}
                    className={filter === "confirmed" ? "legend-pill active" : "legend-pill"}
                    onClick={() => setFilter(filter === "confirmed" ? "all" : "confirmed")}
                  >
                    <span className="s-dot s-dot-confirmed" />
                    Facts {counts.confirmed}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "unclear"}
                    className={filter === "unclear" ? "legend-pill active" : "legend-pill"}
                    onClick={() => setFilter(filter === "unclear" ? "all" : "unclear")}
                  >
                    <span className="s-dot s-dot-unclear" />
                    Vague {counts.unclear}
                  </button>
                </div>
              </div>

              <p className="source-instruction">
                Drag any highlighted phrase directly into the workspace, or click a phrase to inspect.
              </p>

              <blockquote className="annotated-message">
                <AnnotatedQuote
                  text={draft.original}
                  items={citedItems}
                  filter={filter}
                  selectedId={selectedId}
                  draggingId={draggingItem?.id ?? null}
                  onSelect={(item) => setSelectedId(item.id)}
                  onDragStart={(item, e) => {
                    setDraggingItem(item);
                    setSelectedId(item.id);
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("text/plain", item.quote ?? item.summary);
                  }}
                  onDragEnd={() => {
                    setDraggingItem(null);
                    setDropTarget(null);
                  }}
                />
              </blockquote>

              {selected && selected.status !== "missing" ? (
                <div className="selected-inspector">
                  <div className="inspector-info">
                    <span className={`s-dot s-dot-${selected.status}`} />
                    <span className="inspector-tag">{formatSignalTag(selected)}</span>
                    <span className="inspector-quote">{formatSignalMain(selected)}</span>
                  </div>
                  <button
                    type="button"
                    className="inspector-add-btn"
                    onClick={() => quickAddFromSidebar(selected)}
                  >
                    <PlusIcon /> Add to {activeTab === "brief" ? "Brief" : activeTab === "questions" ? "Questions" : "Checklist"}
                  </button>
                </div>
              ) : null}
            </div>

            <div className="gaps-tray">
              <div className="eyebrow-row">
                <span className="sidebar-eyebrow">Unsettled Gaps ({missingItems.length})</span>
                <span className="eyebrow-muted">Not stated · drag to ask</span>
              </div>

              {missingItems.length === 0 ? (
                <p className="no-gaps-note">All core project decisions were addressed in the message.</p>
              ) : (
                <div className="gap-pills">
                  {missingItems.map((item) => (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      title={item.summary}
                      className={[
                        "gap-pill",
                        selectedId === item.id ? "selected" : "",
                        draggingItem?.id === item.id ? "dragging" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => setSelectedId(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          quickAddFromSidebar(item);
                        }
                      }}
                      onDragStart={(e) => {
                        setDraggingItem(item);
                        setSelectedId(item.id);
                        e.dataTransfer.effectAllowed = "copy";
                        e.dataTransfer.setData("text/plain", item.label);
                      }}
                      onDragEnd={() => {
                        setDraggingItem(null);
                        setDropTarget(null);
                      }}
                    >
                      <span className="gap-ring" />
                      <span className="gap-label">{item.label}</span>
                      <button
                        type="button"
                        className="gap-plus"
                        title={`Add ${item.label} to ${activeTab}`}
                        aria-label={`Add ${item.label} to ${activeTab}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          quickAddFromSidebar(item);
                        }}
                      >
                        +
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Left History Dock Bar */}
        <div className="sidebar-bottom-dock">
          <button
            type="button"
            className={historyOpen ? "history-dock-btn active" : "history-dock-btn"}
            title="Toggle brief history"
            onClick={() => {
              setConfirmClearAll(false);
              setHistoryOpen((prev) => !prev);
            }}
          >
            <HistoryIcon />
            <span>History</span>
            {history.length > 0 ? <span className="history-count-badge">{history.length}</span> : null}
          </button>

          {historyOpen ? (
            <button
              type="button"
              className="dock-back-btn"
              onClick={() => setHistoryOpen(false)}
            >
              Back to message
            </button>
          ) : null}
        </div>
      </aside>

      {/* Light Studio Main Workspace */}
      <div className="studio-main">
        <header className="studio-topbar">
          <nav className="segmented-tabs" aria-label="Workspace views">
            <button
              type="button"
              className={[
                "seg-tab",
                activeTab === "brief" ? "active" : "",
                dropTarget === "tab-brief" ? "drop-glow" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => setActiveTab("brief")}
              onDragOver={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                setDropTarget("tab-brief");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "tab-brief" ? null : cur))}
              onDrop={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                const targetSection = CATEGORY_TO_SECTION[draggingItem.category] ?? "constraints";
                insertItemIntoSection(draggingItem, targetSection);
                setActiveTab("brief");
                setDropTarget(null);
                setDraggingItem(null);
              }}
            >
              <BriefIcon />
              <span>Project Brief</span>
              <span className="seg-badge">
                {resolvedSections}/{totalSections}
              </span>
            </button>

            <button
              type="button"
              className={[
                "seg-tab",
                activeTab === "questions" ? "active" : "",
                dropTarget === "tab-questions" ? "drop-glow" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => setActiveTab("questions")}
              onDragOver={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                setDropTarget("tab-questions");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "tab-questions" ? null : cur))}
              onDrop={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                insertItemIntoQuestions(draggingItem);
                setActiveTab("questions");
                setDropTarget(null);
                setDraggingItem(null);
              }}
            >
              <QuestionIcon />
              <span>Client Questions</span>
              <span className="seg-badge">{draft.questions.length}</span>
            </button>

            <button
              type="button"
              className={[
                "seg-tab",
                activeTab === "checklist" ? "active" : "",
                dropTarget === "tab-checklist" ? "drop-glow" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => setActiveTab("checklist")}
              onDragOver={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                setDropTarget("tab-checklist");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "tab-checklist" ? null : cur))}
              onDrop={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                insertItemIntoChecklist(draggingItem);
                setActiveTab("checklist");
                setDropTarget(null);
                setDraggingItem(null);
              }}
            >
              <CheckIcon />
              <span>Checklist</span>
              <span className="seg-badge">{draft.checklist.length}</span>
            </button>
          </nav>

          <div className="topbar-right">
            {activeTab === "brief" ? (
              <button
                type="button"
                className="action-copy-btn"
                onClick={() => void copy("brief", formatBrief(draft))}
              >
                <CopyIcon />
                {copied === "brief" ? "Copied!" : "Copy brief"}
              </button>
            ) : null}
            {activeTab === "questions" ? (
              <button
                type="button"
                className="action-copy-btn"
                onClick={() => void copy("questions", formatQuestions(draft.questions))}
              >
                <CopyIcon />
                {copied === "questions" ? "Copied!" : "Copy questions"}
              </button>
            ) : null}
            {activeTab === "checklist" ? (
              <button
                type="button"
                className="action-copy-btn"
                onClick={() => void copy("checklist", formatChecklist(draft.checklist))}
              >
                <CopyIcon />
                {copied === "checklist" ? "Copied!" : "Copy checklist"}
              </button>
            ) : null}
          </div>
        </header>

        {error ? (
          <div className="studio-error-wrap">
            <p className="banner" role="alert">
              {error}
            </p>
          </div>
        ) : null}

        <main className="studio-canvas">
          {toast ? <div className="studio-toast">{toast}</div> : null}

          {/* --- TAB 1: BENTO PROJECT BRIEF --- */}
          {activeTab === "brief" ? (
            <div className="canvas-container">
              <div className="hero-strip">
                <div className="hero-strip-left">
                  <h2>Scope Specification</h2>
                  <p>Click any card to refine wording, or drop signals from the sidebar into open slots.</p>
                </div>
                <div className="readiness-widget">
                  <div className="readiness-top">
                    <span>Brief clarity</span>
                    <strong>{readinessPct}%</strong>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill" style={{ width: `${readinessPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="bento-grid">
                {draft.brief.sections.map((section, idx) => {
                  const trimmed = section.body.trim();
                  const isTbc = !trimmed || trimmed.toLowerCase() === "to be confirmed";
                  const targetKey = `sec-${section.id}`;
                  const isWide = idx === draft.brief.sections.length - 1 && draft.brief.sections.length % 2 === 1;

                  return (
                    <article
                      key={section.id}
                      className={[
                        "bento-card",
                        isTbc ? "bento-open" : "bento-confirmed",
                        isWide ? "bento-wide" : "",
                        draggingItem ? "bento-droppable" : "",
                        dropTarget === targetKey ? "bento-drop-over" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onDragOver={(e) => {
                        if (!draggingItem) return;
                        e.preventDefault();
                        setDropTarget(targetKey);
                      }}
                      onDragLeave={() => setDropTarget((cur) => (cur === targetKey ? null : cur))}
                      onDrop={(e) => {
                        if (!draggingItem) return;
                        e.preventDefault();
                        insertItemIntoSection(draggingItem, section.id);
                        setDropTarget(null);
                        setDraggingItem(null);
                      }}
                    >
                      <div className="bento-card-head">
                        <div className="bento-title-group">
                          <span className="bento-icon">
                            <SectionIcon id={section.id} />
                          </span>
                          <h3>{section.heading}</h3>
                        </div>
                        <span className={isTbc ? "state-pill pill-open" : "state-pill pill-verified"}>
                          {isTbc ? "Needs confirmation" : "Verified"}
                        </span>
                      </div>

                      <AutoTextarea
                        value={section.body}
                        ariaLabel={section.heading}
                        className={isTbc ? "bento-editor is-tbc" : "bento-editor"}
                        onChange={(val) =>
                          updateDraft({
                            ...draft,
                            brief: {
                              sections: draft.brief.sections.map((cur) =>
                                cur.id === section.id ? { ...cur, body: val } : cur,
                              ),
                            },
                          })
                        }
                      />
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* --- TAB 2: CLIENT QUESTIONS --- */}
          {activeTab === "questions" ? (
            <div
              className={[
                "canvas-container",
                draggingItem ? "drop-zone-active" : "",
                dropTarget === "sheet-questions" ? "drop-zone-over" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onDragOver={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                setDropTarget("sheet-questions");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "sheet-questions" ? null : cur))}
              onDrop={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                insertItemIntoQuestions(draggingItem);
                setDropTarget(null);
                setDraggingItem(null);
              }}
            >
              <div className="hero-strip">
                <div className="hero-strip-left">
                  <h2>Follow-up Questions</h2>
                  <p>Ready to send to the client. Ranked with missing scope decisions first, then vague phrasing.</p>
                </div>
                <button
                  type="button"
                  className="soft-add-btn"
                  onClick={() =>
                    updateDraft({
                      ...draft,
                      questions: [
                        ...draft.questions,
                        {
                          id: `question-${crypto.randomUUID()}`,
                          priority: draft.questions.length + 1,
                          text: "",
                          reason: "Custom clarification",
                        },
                      ],
                    })
                  }
                >
                  <PlusIcon /> Add question
                </button>
              </div>

              {draft.questions.length === 0 ? (
                <div className="empty-drop-card">
                  <p>No open questions. Drag any signal from the left sidebar here to turn it into a question.</p>
                </div>
              ) : (
                <ol className="card-stack">
                  {draft.questions.map((question, idx) => (
                    <li
                      key={question.id}
                      draggable={armedRow === question.id}
                      className="q-card"
                      onDragStart={() => setReorderDrag({ kind: "questions", index: idx })}
                      onDragEnd={() => {
                        setReorderDrag(null);
                        setArmedRow(null);
                      }}
                      onDragOver={(e) => {
                        if (reorderDrag?.kind === "questions") {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        if (reorderDrag?.kind !== "questions") return;
                        e.preventDefault();
                        e.stopPropagation();
                        const reordered = reorderList(draft.questions, reorderDrag.index, idx).map((q, i) => ({
                          ...q,
                          priority: i + 1,
                        }));
                        updateDraft({ ...draft, questions: reordered });
                        setReorderDrag(null);
                        setArmedRow(null);
                      }}
                    >
                      <span
                        className="card-grip"
                        title="Drag to reorder"
                        onMouseDown={() => setArmedRow(question.id)}
                        onMouseUp={() => setArmedRow(null)}
                      >
                        ⋮⋮
                      </span>

                      <span className="q-badge">{String(idx + 1).padStart(2, "0")}</span>

                      <div className="q-card-main">
                        <AutoTextarea
                          value={question.text}
                          placeholder="Write your question for the client…"
                          ariaLabel={`Question ${idx + 1}`}
                          className="q-editor"
                          onChange={(val) =>
                            updateDraft({
                              ...draft,
                              questions: draft.questions.map((cur) =>
                                cur.id === question.id ? { ...cur, text: val } : cur,
                              ),
                            })
                          }
                        />
                        <div className="q-why">
                          <span className="why-pill">Why ask</span>
                          <span>{question.reason}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="card-remove"
                        aria-label="Remove question"
                        onClick={() =>
                          updateDraft({
                            ...draft,
                            questions: draft.questions
                              .filter((q) => q.id !== question.id)
                              .map((q, i) => ({ ...q, priority: i + 1 })),
                          })
                        }
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          {/* --- TAB 3: DELIVERABLES CHECKLIST --- */}
          {activeTab === "checklist" ? (
            <div
              className={[
                "canvas-container",
                draggingItem ? "drop-zone-active" : "",
                dropTarget === "sheet-checklist" ? "drop-zone-over" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onDragOver={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                setDropTarget("sheet-checklist");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "sheet-checklist" ? null : cur))}
              onDrop={(e) => {
                if (!draggingItem) return;
                e.preventDefault();
                insertItemIntoChecklist(draggingItem);
                setDropTarget(null);
                setDraggingItem(null);
              }}
            >
              <div className="hero-strip">
                <div className="hero-strip-left">
                  <h2>Deliverables Checklist</h2>
                  <p>Populated strictly from confirmed scope & features. Drag signals here to add items.</p>
                </div>
                <div className="checklist-controls">
                  {draft.checklist.length > 0 ? (
                    <div className="readiness-widget">
                      <div className="readiness-top">
                        <span>Progress</span>
                        <strong>
                          {doneCount}/{draft.checklist.length}
                        </strong>
                      </div>
                      <div className="meter-track">
                        <div
                          className="meter-fill"
                          style={{
                            width: `${Math.round((doneCount / draft.checklist.length) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="soft-add-btn"
                    onClick={() =>
                      updateDraft({
                        ...draft,
                        checklist: [
                          ...draft.checklist,
                          { id: `check-${crypto.randomUUID()}`, text: "", done: false },
                        ],
                      })
                    }
                  >
                    <PlusIcon /> Add line
                  </button>
                </div>
              </div>

              {draft.checklist.length === 0 ? (
                <div className="empty-drop-card">
                  <p>No confirmed deliverables yet. Drag confirmed scope signals from the sidebar or click “Add line”.</p>
                </div>
              ) : (
                <ul className="card-stack">
                  {draft.checklist.map((item, idx) => (
                    <li
                      key={item.id}
                      draggable={armedRow === item.id}
                      className={item.done ? "c-card is-done" : "c-card"}
                      onDragStart={() => setReorderDrag({ kind: "checklist", index: idx })}
                      onDragEnd={() => {
                        setReorderDrag(null);
                        setArmedRow(null);
                      }}
                      onDragOver={(e) => {
                        if (reorderDrag?.kind === "checklist") {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        if (reorderDrag?.kind !== "checklist") return;
                        e.preventDefault();
                        e.stopPropagation();
                        updateDraft({
                          ...draft,
                          checklist: reorderList(draft.checklist, reorderDrag.index, idx),
                        });
                        setReorderDrag(null);
                        setArmedRow(null);
                      }}
                    >
                      <span
                        className="card-grip"
                        title="Drag to reorder"
                        onMouseDown={() => setArmedRow(item.id)}
                        onMouseUp={() => setArmedRow(null)}
                      >
                        ⋮⋮
                      </span>

                      <input
                        type="checkbox"
                        checked={item.done}
                        aria-label={`Mark done: ${item.text || "checklist item"}`}
                        onChange={() => updateChecklist(draft, item.id, { done: !item.done }, updateDraft)}
                      />

                      <input
                        type="text"
                        value={item.text}
                        placeholder="Describe deliverable…"
                        aria-label="Checklist item"
                        className="c-input"
                        onChange={(event) => updateChecklist(draft, item.id, { text: event.target.value }, updateDraft)}
                      />

                      <button
                        type="button"
                        className="card-remove"
                        aria-label="Remove item"
                        onClick={() => removeChecklist(draft, item.id, updateDraft)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </main>
      </div>

      {/* Modal for New / Edit Paste */}
      {showInputModal ? (
        <div className="modal-backdrop" onClick={() => setShowInputModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Analyze client request</h3>
              <button type="button" className="card-remove" onClick={() => setShowInputModal(false)}>
                ×
              </button>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void onDraft();
              }}
            >
              <textarea
                value={requestText}
                onChange={(event) => {
                  const value = event.target.value;
                  setRequestText(value);
                  if (formError && value.trim()) {
                    setFormError(null);
                  }
                }}
                placeholder="Paste client message…"
                rows={5}
              />
              {formError ? <p className="form-error">{formError}</p> : null}
              <div className="modal-actions">
                <div className="sample-group">
                  <button
                    type="button"
                    className="preset-chip"
                    onClick={() => {
                      setRequestText(draft.original);
                      setFormError(null);
                    }}
                  >
                    Edit current text
                  </button>
                </div>
                <div className="modal-btns">
                  <button type="button" className="soft-add-btn" onClick={() => setShowInputModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="cta-btn" disabled={loading}>
                    {loading ? "Analyzing…" : "Draft brief"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AutoTextarea({
  value,
  onChange,
  className,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.max(26, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function formatSignalTag(item: ReviewItem): string {
  if (item.status === "missing") return "Missing";
  if (item.status === "unclear") return "Vague term";
  return CATEGORY_LABEL[item.category] ?? "Confirmed";
}

function formatSignalMain(item: ReviewItem): string {
  if (item.status === "missing") return item.label;
  if (item.quote) return `“${item.quote}”`;
  return item.label;
}

type TextSegment = {
  start: number;
  end: number;
  item: ReviewItem | null;
};

function buildSegments(text: string, items: ReviewItem[]): TextSegment[] {
  if (!text) return [];
  const points = new Set<number>([0, text.length]);
  for (const item of items) {
    if (item.quote_start !== null && item.quote_end !== null) {
      points.add(item.quote_start);
      points.add(item.quote_end);
    }
  }
  const sorted = Array.from(points).sort((a, b) => a - b);
  const raw: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const segStart = sorted[i];
    const segEnd = sorted[i + 1];
    if (segStart >= segEnd) continue;

    const covering = items.filter(
      (it) =>
        it.quote_start !== null &&
        it.quote_end !== null &&
        it.quote_start <= segStart &&
        it.quote_end >= segEnd,
    );

    let winner: ReviewItem | null = null;
    if (covering.length > 0) {
      covering.sort((a, b) => {
        const lenA = (a.quote_end ?? 0) - (a.quote_start ?? 0);
        const lenB = (b.quote_end ?? 0) - (b.quote_start ?? 0);
        if (lenA !== lenB) return lenA - lenB;
        if (a.status !== b.status) return a.status === "unclear" ? -1 : 1;
        return 0;
      });
      winner = covering[0];
    }

    const prev = raw[raw.length - 1];
    if (prev && prev.item?.id === winner?.id) {
      prev.end = segEnd;
    } else {
      raw.push({ start: segStart, end: segEnd, item: winner });
    }
  }
  return raw;
}

function AnnotatedQuote({
  text,
  items,
  filter,
  selectedId,
  draggingId,
  onSelect,
  onDragStart,
  onDragEnd,
}: {
  text: string;
  items: ReviewItem[];
  filter: HighlightFilter;
  selectedId: string | null;
  draggingId: string | null;
  onSelect: (item: ReviewItem) => void;
  onDragStart: (item: ReviewItem, e: React.DragEvent<HTMLSpanElement>) => void;
  onDragEnd: () => void;
}) {
  const segments = buildSegments(text, items);

  return (
    <>
      {segments.map((seg) => {
        const slice = text.slice(seg.start, seg.end);
        if (!seg.item) {
          return <span key={`${seg.start}-${seg.end}`}>{slice}</span>;
        }
        const item = seg.item;
        const dimmed = filter !== "all" && item.status !== filter;
        const leadMatch = slice.match(/^\s+/);
        const trailMatch = slice.match(/\s+$/);
        const lead = leadMatch ? leadMatch[0] : "";
        const trail = trailMatch && trailMatch[0].length < slice.length ? trailMatch[0] : "";
        const core = slice.slice(lead.length, slice.length - trail.length);

        if (!core) {
          return <span key={`${seg.start}-${seg.end}`}>{slice}</span>;
        }

        return (
          <span key={`${seg.start}-${seg.end}`}>
            {lead}
            <span
              role="button"
              tabIndex={0}
              draggable
              title={`${formatSignalTag(item)}: Drag into workspace or click to select`}
              className={[
                "inline-hl",
                `hl-${item.status}`,
                selectedId === item.id ? "is-selected" : "",
                draggingId === item.id ? "is-dragging" : "",
                dimmed ? "is-dimmed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onSelect(item)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(item);
                }
              }}
              onDragStart={(e) => onDragStart(item, e)}
              onDragEnd={onDragEnd}
            >
              {core}
            </span>
            {trail}
          </span>
        );
      })}
    </>
  );
}

/* Crisp Minimal SVG Icons */
function ServiceIcon({ id }: { id: string }) {
  switch (id) {
    case "verify":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinejoin="round" />
          <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "vague":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.35-4.35M11 8v3m0 3h.01" strokeLinecap="round" />
        </svg>
      );
    case "gaps":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" strokeDasharray="3 2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M9 11l3 3L22 4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" strokeLinecap="round" />
        </svg>
      );
  }
}

function SectionIcon({ id }: { id: string }) {
  switch (id) {
    case "outcome":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "scope":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <path d="M3 9h18M9 9v11" />
        </svg>
      );
    case "features":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" strokeLinejoin="round" />
        </svg>
      );
    case "content":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6M8 13h8M8 17h5" />
        </svg>
      );
    case "deadline":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="5" width="18" height="16" rx="2.5" />
          <path d="M16 3v4M8 3v4M3 10h18" strokeLinecap="round" />
        </svg>
      );
    case "definition_of_done":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" strokeLinejoin="round" />
        </svg>
      );
  }
}

function BriefIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function QuestionIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.7 8.7 0 0 1-4-.9L3 20l1.3-4.5A8.3 8.3 0 0 1 3 11.5a8.5 8.5 0 0 1 18 0z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 11l3 3L22 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
      <path d="M12 5v14M5 12h14" strokeLinecap="round" />
    </svg>
  );
}

function PasteIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" />
      <path d="M17 8l-5-5-5 5M12 3v12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
    </svg>
  );
}

function PinIcon({ filled }: { filled?: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 17v5M9 4h6l1 6 3 2v2H5v-2l3-2 1-6z" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChatDocIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeLinejoin="round" />
    </svg>
  );
}

function HistoryListView({
  history,
  activeId,
  search,
  onSearchChange,
  renamingId,
  renameDraft,
  onStartRename,
  onRenameChange,
  onCommitRename,
  onCancelRename,
  onSelect,
  onTogglePin,
  onDelete,
  confirmClearAll,
  onClearAll,
  onClose,
}: {
  history: HistoryEntry[];
  activeId: string | null;
  search: string;
  onSearchChange: (val: string) => void;
  renamingId: string | null;
  renameDraft: string;
  onStartRename: (entry: HistoryEntry) => void;
  onRenameChange: (val: string) => void;
  onCommitRename: (id: string) => void;
  onCancelRename: () => void;
  onSelect: (entry: HistoryEntry) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  confirmClearAll: boolean;
  onClearAll: () => void;
  onClose: () => void;
}) {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? history.filter(
      (h) =>
        h.title.toLowerCase().includes(q) || h.analysis.original.toLowerCase().includes(q),
    )
    : history;

  const groups = groupHistoryByDate(filtered);

  return (
    <div className="history-panel">
      <div className="history-panel-head">
        <div className="history-head-title">
          <HistoryIcon />
          <span>Brief History</span>
        </div>
        <button type="button" className="history-close-btn" aria-label="Close history" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="history-search-wrap">
        <SearchIcon />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search briefs…"
          aria-label="Search brief history"
        />
        {search ? (
          <button type="button" className="search-clear" onClick={() => onSearchChange("")}>
            ×
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="history-empty">
          <p>{history.length === 0 ? "No saved briefs yet. Draft a brief and it will appear here automatically." : "No briefs match your search."}</p>
        </div>
      ) : (
        <div className="history-groups">
          {groups.map((group) => (
            <div key={group.label} className="history-group">
              <div className="history-group-label">{group.label}</div>
              <ul className="history-items">
                {group.entries.map((entry) => {
                  const isActive = entry.id === activeId;
                  const isRenaming = renamingId === entry.id;
                  const verifiedCount = entry.analysis.brief.sections.filter((s) => {
                    const v = s.body.trim().toLowerCase();
                    return v !== "" && v !== "to be confirmed";
                  }).length;

                  return (
                    <li key={entry.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={isActive ? "history-row active" : "history-row"}
                        onClick={() => {
                          if (!isRenaming) onSelect(entry);
                        }}
                        onKeyDown={(e) => {
                          if (!isRenaming && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onSelect(entry);
                          }
                        }}
                      >
                        <span className="history-row-icon">
                          <ChatDocIcon />
                        </span>

                        <div className="history-row-body">
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              className="history-rename-input"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => onRenameChange(e.target.value)}
                              onBlur={() => onCommitRename(entry.id)}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  onCommitRename(entry.id);
                                } else if (e.key === "Escape") {
                                  onCancelRename();
                                }
                              }}
                            />
                          ) : (
                            <>
                              <div className="history-row-title">{entry.title}</div>
                              <div className="history-row-meta">
                                <span>{formatRelativeTime(entry.updatedAt)}</span>
                                <span>·</span>
                                <span>
                                  {verifiedCount}/{entry.analysis.brief.sections.length} verified
                                </span>
                              </div>
                            </>
                          )}
                        </div>

                        {!isRenaming ? (
                          <div className="history-row-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className={entry.pinned ? "h-act-btn pinned" : "h-act-btn"}
                              title={entry.pinned ? "Unpin" : "Pin to top"}
                              aria-label={entry.pinned ? "Unpin brief" : "Pin brief"}
                              onClick={() => onTogglePin(entry.id)}
                            >
                              <PinIcon filled={entry.pinned} />
                            </button>
                            <button
                              type="button"
                              className="h-act-btn"
                              title="Rename"
                              aria-label="Rename brief"
                              onClick={() => onStartRename(entry)}
                            >
                              <EditIcon />
                            </button>
                            <button
                              type="button"
                              className="h-act-btn danger"
                              title="Delete"
                              aria-label="Delete brief"
                              onClick={() => onDelete(entry.id)}
                            >
                              <TrashIcon />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 ? (
        <div className="history-panel-foot">
          <button
            type="button"
            className={confirmClearAll ? "clear-history-btn confirm" : "clear-history-btn"}
            onClick={onClearAll}
          >
            <TrashIcon />
            <span>{confirmClearAll ? "Click again to clear all" : "Clear history"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function loadStoredHistory(): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HistoryEntry =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as HistoryEntry).id === "string" &&
        typeof (item as HistoryEntry).title === "string" &&
        typeof (item as HistoryEntry).analysis?.original === "string",
    );
  } catch {
    return [];
  }
}

function saveStoredHistory(entries: HistoryEntry[]) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function deriveHistoryTitle(analysis: Analysis): string {
  const confirmedScope = analysis.items.find((i) => i.status === "confirmed" && i.category === "scope");
  const confirmedAudience = analysis.items.find((i) => i.status === "confirmed" && i.category === "audience");
  if (confirmedAudience?.quote && confirmedScope?.quote) {
    const combined = `${capitalize(confirmedAudience.quote)} · ${confirmedScope.quote}`;
    return truncateTitle(combined, 46);
  }
  if (confirmedScope?.quote) {
    return truncateTitle(capitalize(confirmedScope.quote), 46);
  }
  const cleaned = analysis.original
    .replace(/^(hi|hello|hey|dear team|please)[,!.\s-]*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const firstSentence = cleaned.split(/[.!?\n]/)[0]?.trim() || analysis.original.trim();
  return truncateTitle(capitalize(firstSentence), 46);
}

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function truncateTitle(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1).trimEnd()}…`;
}

function groupHistoryByDate(entries: HistoryEntry[]): { label: string; entries: HistoryEntry[] }[] {
  const pinned = entries.filter((e) => e.pinned).sort((a, b) => b.updatedAt - a.updatedAt);
  const unpinned = entries.filter((e) => !e.pinned).sort((a, b) => b.updatedAt - a.updatedAt);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOf7Days = startOfToday - 7 * 86_400_000;

  const today: HistoryEntry[] = [];
  const yesterday: HistoryEntry[] = [];
  const prev7: HistoryEntry[] = [];
  const older: HistoryEntry[] = [];

  for (const item of unpinned) {
    if (item.updatedAt >= startOfToday) {
      today.push(item);
    } else if (item.updatedAt >= startOfYesterday) {
      yesterday.push(item);
    } else if (item.updatedAt >= startOf7Days) {
      prev7.push(item);
    } else {
      older.push(item);
    }
  }

  const groups: { label: string; entries: HistoryEntry[] }[] = [];
  if (pinned.length > 0) groups.push({ label: "Pinned", entries: pinned });
  if (today.length > 0) groups.push({ label: "Today", entries: today });
  if (yesterday.length > 0) groups.push({ label: "Yesterday", entries: yesterday });
  if (prev7.length > 0) groups.push({ label: "Previous 7 Days", entries: prev7 });
  if (older.length > 0) groups.push({ label: "Older", entries: older });
  return groups;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function updateChecklist(
  draft: Analysis,
  id: string,
  patch: Partial<ChecklistItem>,
  setDraft: (next: Analysis) => void,
) {
  setDraft({
    ...draft,
    checklist: draft.checklist.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  });
}

function removeChecklist(draft: Analysis, id: string, setDraft: (next: Analysis) => void) {
  setDraft({
    ...draft,
    checklist: draft.checklist.filter((item) => item.id !== id),
  });
}

function formatBrief(draft: Analysis): string {
  return draft.brief.sections.map((section) => `${section.heading}\n${section.body}`).join("\n\n");
}

function formatChecklist(items: ChecklistItem[]): string {
  if (items.length === 0) {
    return "No confirmed deliverables yet.";
  }
  return items.map((item) => `${item.done ? "[x]" : "[ ]"} ${item.text}`).join("\n");
}

function formatQuestions(questions: Analysis["questions"]): string {
  if (questions.length === 0) {
    return "No open questions.";
  }
  return questions.map((question) => `${question.priority}. ${question.text}\nWhy: ${question.reason}`).join("\n\n");
}
