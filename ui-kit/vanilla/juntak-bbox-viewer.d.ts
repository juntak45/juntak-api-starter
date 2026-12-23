// SPDX-License-Identifier: MIT
export type Page = { page: number; imageUrl: string; width: number; height: number };
export type Item = {
  id: string;
  label: string;
  value: string;
  page: number;
  bbox: [number, number, number, number];
  confidence?: number;
  kind?: "cell" | "clause" | "callout" | "leak" | "diff";
  verified?: boolean;
};
export type ViewerOptions = { pages: Page[]; items: Item[]; highlightReview?: boolean };
export function fromJuntakParseResponse(
  data: unknown,
  pageImageUrls?: Array<string | Omit<Page, "page">>,
  side?: "old" | "new",
): ViewerOptions;
export function mountJuntakBBoxViewer(container: HTMLElement, options: ViewerOptions): () => void;
