import { useState } from "react";
import { analyzeRequest } from "./api";
import type { Analysis, ChecklistItem, Status } from "./types";

const STATUS_LABEL: Record<Status, string> = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
};

export default function App() {
  const [requestText, setRequestText] = useState("");
  const [draft, setDraft] = useState<Analysis | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function onDraft() {
    if (!requestText.trim()) {
      setFormError("Paste a project request first.");
      return;
    }
    setFormError(null);
    setError(null);
    setLoading(true);
    try {
      const next = await analyzeRequest(requestText);
      const firstCited = next.items.find((item) => item.quote_start !== null);
      setDraft(next);
      setSelectedId(firstCited?.id ?? next.items[0]?.id ?? null);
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

  const selected = draft?.items.find((item) => item.id === selectedId) ?? null;

  return (
    <div className="page">
      <header className="masthead">
        <p className="eyebrow">BriefReady</p>
        <h1>Turn a pasted request into a brief you can defend.</h1>
        <p className="lede">
          Confirmed details stay. Vague wording and missing decisions stay open until the client answers.
        </p>
      </header>

      <form
        className="request"
        onSubmit={(event) => {
          event.preventDefault();
          void onDraft();
        }}
      >
        <label htmlFor="request">Project request</label>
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
          placeholder="Paste the message you received…"
          rows={8}
        />
        {formError ? <p className="form-error">{formError}</p> : null}
        <div className="request-actions">
          <button type="submit" className="primary" disabled={loading}>
            {loading ? "Drafting…" : "Draft brief"}
          </button>
        </div>
      </form>

      {error ? (
        <p className="banner" role="alert">
          {error}
        </p>
      ) : null}

      {draft ? (
        <div className="results">
          <section className="review-grid">
            <article className="panel">
              <h2>Original request</h2>
              <blockquote className="quote">
                <QuotedText
                  text={draft.original}
                  start={selected?.quote_start ?? null}
                  end={selected?.quote_end ?? null}
                />
              </blockquote>
              <p className="hint">Select a review point to highlight its phrase.</p>
            </article>

            <article className="panel">
              <h2>Review</h2>
              <ul className="review-list">
                {draft.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={item.id === selectedId ? "review-item selected" : "review-item"}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className={`status status-${item.status}`}>{STATUS_LABEL[item.status]}</span>
                      <span className="review-label">{item.label}</span>
                      <span className="review-summary">{item.summary}</span>
                      {item.quote ? <span className="citation">“{item.quote}”</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Brief</h2>
              <button type="button" onClick={() => void copy("brief", formatBrief(draft))}>
                {copied === "brief" ? "Copied" : "Copy brief"}
              </button>
            </div>
            <p className="hint">Unresolved sections stay “To be confirmed” until you or the client fill them in.</p>
            <div className="sections">
              {draft.brief.sections.map((section) => (
                <label key={section.id} className="field">
                  <span>{section.heading}</span>
                  <textarea
                    value={section.body}
                    rows={section.body.split("\n").length + 1}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        brief: {
                          sections: draft.brief.sections.map((current) =>
                            current.id === section.id ? { ...current, body: event.target.value } : current,
                          ),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="split">
            <article className="panel">
              <div className="panel-head">
                <h2>Deliverables checklist</h2>
                <button type="button" onClick={() => void copy("checklist", formatChecklist(draft.checklist))}>
                  {copied === "checklist" ? "Copied" : "Copy checklist"}
                </button>
              </div>
              {draft.checklist.length === 0 ? (
                <p className="hint">No confirmed deliverables yet. Add a line when the client confirms scope.</p>
              ) : null}
              <ul className="checklist">
                {draft.checklist.map((item) => (
                  <li key={item.id}>
                    <input
                      type="checkbox"
                      checked={item.done}
                      aria-label={`Mark done: ${item.text || "checklist item"}`}
                      onChange={() => updateChecklist(draft, item.id, { done: !item.done }, setDraft)}
                    />
                    <input
                      type="text"
                      value={item.text}
                      aria-label="Checklist item"
                      onChange={(event) => updateChecklist(draft, item.id, { text: event.target.value }, setDraft)}
                    />
                    <button type="button" className="text-button" onClick={() => removeChecklist(draft, item.id, setDraft)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    checklist: [
                      ...draft.checklist,
                      { id: `check-${crypto.randomUUID()}`, text: "", done: false },
                    ],
                  })
                }
              >
                Add line
              </button>
            </article>

            <article className="panel">
              <div className="panel-head">
                <h2>Questions for the client</h2>
                <button type="button" onClick={() => void copy("questions", formatQuestions(draft.questions))}>
                  {copied === "questions" ? "Copied" : "Copy questions"}
                </button>
              </div>
              {draft.questions.length === 0 ? (
                <p className="hint">No open questions from this request.</p>
              ) : (
                <ol className="questions">
                  {draft.questions.map((question) => (
                    <li key={question.id}>
                      <span className="priority">{question.priority}</span>
                      <div>
                        <textarea
                          value={question.text}
                          rows={2}
                          aria-label={`Question ${question.priority}`}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              questions: draft.questions.map((current) =>
                                current.id === question.id ? { ...current, text: event.target.value } : current,
                              ),
                            })
                          }
                        />
                        <p className="reason">{question.reason}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </article>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function QuotedText({ text, start, end }: { text: string; start: number | null; end: number | null }) {
  if (start === null || end === null || start < 0 || end > text.length || start >= end) {
    return <>{text}</>;
  }
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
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
