# BriefReady User Guide

**Live App:** [https://www.briefready.dpdns.org/](https://www.briefready.dpdns.org/)

BriefReady turns messy client emails, Slack messages, or chat inquiries into a verified project brief, a deliverables checklist, and clear follow-up questions without guessing missing facts. This guide walks through every part of the application step by step.

---

## 1. Landing Screen & Floating Navigation

Open [https://www.briefready.dpdns.org/](https://www.briefready.dpdns.org/) to access the BriefReady analyzer.

![Landing Screen and Analyzer](docs/images/01-landing-analyzer.png)

- **Floating Navbar:** Jump smoothly between **Analyzer**, **Services**, and **How it works**.
- **History Shortcut:** Once you have drafted at least one brief in your browser, a **History** button appears in the top bar so you can reopen past sessions right away.
- **Get started:** Clicking **Get started** loads a realistic sample client inquiry into the box so you can test the full workflow in one click.

---

## 2. Entering or Importing a Client Inquiry

You can provide a client request in several ways inside the **Client message** box:

![Composer Populated with Inquiry and Quick Tools](docs/images/02-composer-filled.png)

- **Type or Paste Directly:** Paste any raw email, WhatsApp message, or discovery note.
- **1-Click `Paste` Button:** Reads text directly from your clipboard into the editor.
- **`Import .txt` Button:** Load a saved `.txt`, `.md`, or `.eml` inquiry file from your computer.
- **Word Counter & `Clear`:** Track message length live and clear the box in one click when starting fresh.
- **Run Analysis:** Click **Draft brief** or press **`Ctrl + Enter`** (`Cmd + Enter` on macOS) inside the message box.

---

## 3. Services & Workflow Overview

Scrolling down on the landing page explains the four verification steps BriefReady runs on every inquiry:

![Services and Workflow Section](docs/images/03-services-overview.png)

1. **Verbatim Quote Verification:** Keeps confirmed requirements only when they match exact words in the paste.
2. **Vague-Wording Traps Flagged:** Separates subjective words like *"modern"*, *"sleek"*, or *"quickly"* from concrete specifications.
3. **5-Pillar Missing Decision Check:** Audits Scope, Features, Content Ownership, Timeline, and Definition of Done.
4. **Interactive Brief, Questions & Checklist:** Generates editable outputs ready to refine and copy.

---

## 4. Reviewing the Source Message & Editing the Project Brief

After analysis completes, BriefReady opens the two-pane studio workspace on the **Project Brief** tab:

![Project Brief Studio and Inline Highlights](docs/images/04-workspace-brief.png)

### Left Pane: Inline-Highlighted Source Message
- **Green Highlights (Confirmed Facts):** Exact phrases from the client's message that state concrete scope, features, dates, audience, or budget.
- **Amber Dashed Highlights (Vague Wording):** Subjective terms that require client clarification before committing to scope.
- **Filter Pills (`All`, `Facts`, `Vague`):** Isolate confirmed facts or vague phrasing inside the paragraph in one click.
- **Selection Inspector Bar:** Clicking any highlighted phrase displays its category and a quick **`+ Add to Brief`** (or Questions / Checklist) button right beneath the quote.
- **Unsettled Gaps Pills:** Core project decisions that the client never mentioned (such as *Content responsibility* or *Definition of done*) appear as compact pills below the message.

### Right Pane: Scope Specification Bento Cards
- **Brief Clarity Meter:** Tracks how many of the 7 brief sections are confirmed versus open.
- **`Verified` vs. `Needs confirmation` Cards:** Sections backed by client quotes show **Verified**; unstated sections stay **`To be confirmed`** so guesses never enter your brief.
- **Direct Drag-and-Drop:** Grab any green or amber highlighted phrase directly inside the client message (or any Unsettled Gap pill) and drop it onto any Brief card or top tab button.
- **Inline Editing & Copy:** Click inside any card to edit text directly (cards resize automatically as you type), then click **Copy brief** in the top-right corner to copy clean plain text.

---

## 5. Sending Context-Aware Client Questions

Switch to the **Client Questions** tab at the top to prepare your reply to the client:

![Prioritized Client Follow-Up Questions](docs/images/05-client-questions.png)

- **Smart Priority Order:** Questions about missing core decisions appear first, followed by questions clarifying vague adjectives.
- **Combined Vague Phrasing:** Related style words (such as *"modern"* and *"sleek"*) are merged into a single natural question rather than repetitive lines.
- **`Why ask` Rationale:** Every card explains how answering that question protects your schedule, budget, or revision scope.
- **Customize & Reorder:** Click any question to reword it, drag the **`⋮⋮`** handle on the left to reorder priorities, click **`+ Add question`** to add your own, hover to remove (`×`), and click **Copy questions** to paste directly into your email or Slack reply.

---

## 6. Tracking the Deliverables Checklist & Brief History

Switch to the **Checklist** tab to manage confirmed deliverables, or click **History** in the bottom-left corner of the sidebar to manage saved sessions:

![Deliverables Checklist and Brief History Drawer](docs/images/06-checklist-and-history.png)

### Deliverables Checklist
- Populated strictly from confirmed scope and feature quotes (never from guesses or vague adjectives).
- Check items off to update the **Progress** meter, edit text inline, drag **`⋮⋮`** to reorder, click **`+ Add line`** as the client confirms more scope, and click **Copy checklist** anytime.

### Saved Brief History (Bottom-Left Dock)
- **Automatic Local Saving:** Every brief you generate and every edit you make is saved automatically in your browser.
- **Date Grouping & Search:** Past briefs are organized under **Pinned**, **Today**, **Yesterday**, **Previous 7 Days**, and **Older**, with instant keyword search across titles and client messages.
- **Pin, Rename & Delete:** Hover over any saved brief to pin it to the top, rename its title inline, or delete it.
- **Start a New Brief:** Click **`+ New paste`** at the top of the sidebar anytime to analyze a fresh client message while keeping earlier briefs saved in History.
