export type Status = "confirmed" | "unclear" | "missing";

export type ReviewItem = {
  id: string;
  category: string;
  label: string;
  status: Status;
  summary: string;
  quote: string | null;
  quote_start: number | null;
  quote_end: number | null;
};

export type BriefSection = {
  id: string;
  heading: string;
  body: string;
};

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type ClientQuestion = {
  id: string;
  priority: number;
  text: string;
  reason: string;
};

export type Analysis = {
  original: string;
  items: ReviewItem[];
  brief: { sections: BriefSection[] };
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
};

export type HistoryEntry = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  analysis: Analysis;
};
