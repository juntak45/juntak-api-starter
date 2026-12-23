// SPDX-License-Identifier: MIT
"use client";
import * as React from "react";
import { mountJuntakBBoxViewer, type ViewerOptions } from "../vanilla/juntak-bbox-viewer.js";
import "../vanilla/juntak-bbox-viewer.css";
export {
  fromJuntakParseResponse,
  type ViewerOptions,
  type Page,
  type Item,
} from "../vanilla/juntak-bbox-viewer.js";

export function JuntakBBoxViewer({
  pages,
  items,
  highlightReview,
  className,
  style,
}: ViewerOptions & { className?: string; style?: React.CSSProperties }) {
  const host = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (host.current) return mountJuntakBBoxViewer(host.current, { pages, items, highlightReview });
  }, [pages, items, highlightReview]);
  return <div ref={host} className={className} style={{ height: "75dvh", ...style }} />;
}
export default JuntakBBoxViewer;
