import type { Analysis } from "./types";

export async function analyzeRequest(requestText: string): Promise<Analysis> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_text: requestText }),
  });

  if (!response.ok) {
    let message = "The review could not be completed. Try again.";
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        message = payload.detail;
      }
    } catch {
      // The body was not JSON; keep the fallback message.
    }
    throw new Error(message);
  }

  return (await response.json()) as Analysis;
}
