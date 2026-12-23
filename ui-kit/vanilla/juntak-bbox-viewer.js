// SPDX-License-Identifier: MIT
// The image and SVG share a coordinate system, independent of raster resolution.
export function fromJuntakParseResponse(data, pageImageUrls = [], side = "new") {
  const source = data.pages ?? data.raw_json?.pages ?? [];
  const pages = new Map(),
    items = [];
  function addPage(n, w, h, url) {
    const supplied = pageImageUrls[n - 1];
    const page = {
      page: n,
      width: supplied?.width ?? w,
      height: supplied?.height ?? h,
      imageUrl: typeof supplied === "string" ? supplied : (supplied?.imageUrl ?? url),
    };
    if (page.width > 0 && page.height > 0 && page.imageUrl) pages.set(n, page);
  }
  source.forEach((p) => addPage(p.page, p.width, p.height, p.image_data_url));
  function add(entry, loc, kind, label, value) {
    const page = loc.source_page ?? loc.page;
    const bbox = loc.source_bbox ?? loc.bbox;
    if (
      !Array.isArray(bbox) ||
      bbox.length !== 4 ||
      !bbox.every(Number.isFinite) ||
      bbox[2] <= bbox[0] ||
      bbox[3] <= bbox[1] ||
      !page
    )
      return;
    if (!pages.has(page)) addPage(page, loc.page_width, loc.page_height);
    items.push({
      id: page + "-" + (entry.cell_id ?? entry.id ?? kind) + "-" + items.length,
      page,
      bbox,
      kind,
      label,
      value: String(value ?? ""),
      confidence: entry.confidence,
      verified: entry.verified,
    });
  }
  for (const p of source) {
    for (const t of p.tables ?? [])
      for (const c of t.cells ?? [])
        add(
          c,
          { page: p.page, ...c },
          "cell",
          `Table ${t.table_index + 1} / R${c.row + 1} C${c.col + 1}`,
          c.text,
        );
    for (const b of p.blocks ?? [])
      if (b.type !== "table" || !p.tables?.length)
        add(b, { page: p.page, ...b }, "clause", b.type, b.text);
  }
  for (const change of data.changes ?? []) {
    const loc = change[side + "_loc"];
    if (loc)
      add(
        change,
        loc,
        "diff",
        change.kind ?? change.change_type ?? "Change",
        change[side + "_text"],
      );
  }
  for (const b of data.fake_redaction_boxes ?? [])
    add(b, b, "leak", "Redaction leak", b.hidden_char_count + " hidden characters");
  return { pages: [...pages.values()].sort((a, b) => a.page - b.page), items };
}

const uncertain = (i) =>
  i.kind === "leak" ||
  i.verified === false ||
  (Number.isFinite(i.confidence) && i.confidence < 0.9);
export function mountJuntakBBoxViewer(container, { pages, items, highlightReview = true }) {
  const root = document.createElement("section");
  root.className = "jbb";
  root.tabIndex = 0;
  root.setAttribute("aria-label", "Document citations");
  root.innerHTML = `<section class="jb-left">
 <div class="jb-tools"><strong>Source</strong><span class="jb-page"></span>
 <button aria-label="Zoom out">−</button><button aria-label="Reset zoom">100%</button><button aria-label="Zoom in">+</button></div>
 <div class="jb-view"><div class="jb-sheet"><img alt=""><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg></div></div>
 <output></output></section>
 <section class="jb-right"><div class="jb-tools"><strong>Citations</strong><span class="jb-count"></span>
 <button aria-pressed="false" class="jb-filter">Needs Review &lt; 0.90</button></div>
 <div class="jb-list"></div></section>`;
  container.replaceChildren(root);
  const get = (s) => root.querySelector(s);
  const view = get(".jb-view"),
    sheet = get(".jb-sheet"),
    img = get("img"),
    svg = get("svg"),
    list = get(".jb-list"),
    filter = get(".jb-filter");
  const [minus, reset, plus] = root.querySelectorAll(".jb-left button");
  const byPage = new Map(pages.map((p) => [p.page, p]));
  const available = items.filter((i) => byPage.has(i.page));
  const rows = new Map(),
    boxes = new Map();
  let visible,
    selected,
    current,
    zoom = 100,
    review = false;
  const behavior = () =>
    matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";

  function renderPage(p) {
    current = p;
    get(".jb-page").textContent = "p." + p.page;
    img.alt = "Document page " + p.page;
    img.src = p.imageUrl;
    sheet.style.aspectRatio = p.width + "/" + p.height;
    svg.setAttribute("viewBox", `0 0 ${p.width} ${p.height}`);
    svg.replaceChildren();
    boxes.clear();
    // Smaller regions remain clickable inside larger blocks.
    const area = (i) => (i.bbox[2] - i.bbox[0]) * (i.bbox[3] - i.bbox[1]);
    for (const i of visible.filter((i) => i.page === p.page).sort((a, b) => area(b) - area(a))) {
      const rect = document.createElementNS(svg.namespaceURI, "rect");
      const [x, y, right, bottom] = i.bbox;
      for (const [key, value] of Object.entries({ x, y, width: right - x, height: bottom - y }))
        rect.setAttribute(key, value);
      rect.dataset.id = i.id;
      if (highlightReview && uncertain(i)) rect.classList.add("review");
      rect.onclick = () => {
        root.focus({ preventScroll: true });
        select(i);
      };
      boxes.set(i, rect);
      svg.append(rect);
    }
  }
  function center(smooth) {
    if (!selected) return;
    const [x, y, r, b] = selected.bbox;
    view.scrollTo({
      left: (sheet.offsetWidth * (x + r)) / 2 / current.width - view.clientWidth / 2,
      top: (sheet.offsetHeight * (y + b)) / 2 / current.height - view.clientHeight / 2,
      behavior: smooth ? behavior() : "instant",
    });
  }
  function select(i, smooth = true) {
    rows.get(selected)?.setAttribute("aria-current", "false");
    boxes.get(selected)?.classList.remove("active");
    selected = i;
    const p = byPage.get(i.page);
    if (current !== p) renderPage(p);
    const box = boxes.get(i),
      row = rows.get(i);
    row.setAttribute("aria-current", "true");
    box.classList.add("active");
    if (behavior() === "smooth") box.animate([{ fillOpacity: 0.75 }, { fillOpacity: 0.23 }], 450);
    get("output").textContent = `p.${i.page} [${i.bbox.join(", ")}]`;
    center(smooth);
    if (
      row.offsetTop < list.scrollTop ||
      row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight
    )
      list.scrollTo({
        top: row.offsetTop + (row.offsetHeight - list.clientHeight) / 2,
        behavior: smooth ? behavior() : "instant",
      });
  }
  function populate() {
    visible = available.filter((i) => !review || uncertain(i));
    get(".jb-count").textContent = visible.length;
    rows.clear();
    list.replaceChildren();
    current = null;
    for (const i of visible) {
      const row = document.createElement("button");
      row.dataset.id = i.id;
      row.type = "button";
      const meta = document.createElement("small"),
        value = document.createElement("span");
      meta.textContent = `p.${i.page} / ${i.label}`;
      if (Number.isFinite(i.confidence))
        meta.textContent += " / " + Number((i.confidence * 100).toFixed(2)) + "%";
      if (highlightReview && uncertain(i)) row.className = "review";
      value.textContent = i.value || "Empty cell";
      row.append(meta, value);
      row.onclick = () => select(i);
      rows.set(i, row);
      list.append(row);
    }
    sheet.hidden = !pages.length;
    if (visible.length) select(rows.has(selected) ? selected : visible[0], false);
    else {
      selected = null;
      if (pages.length) renderPage(pages[0]);
      list.textContent = review
        ? "No citations need review."
        : "No citations with matching page images.";
      get("output").textContent = "";
    }
  }
  function setZoom(n) {
    zoom = Math.max(50, Math.min(400, n));
    sheet.style.width = zoom + "%";
    reset.textContent = zoom + "%";
    minus.disabled = zoom === 50;
    plus.disabled = zoom === 400;
    center(false);
  }
  for (const button of root.querySelectorAll("button")) button.type = "button";
  minus.onclick = () => setZoom(zoom - 25);
  plus.onclick = () => setZoom(zoom + 25);
  reset.onclick = () => setZoom(100);
  filter.onclick = () => {
    review = !review;
    filter.setAttribute("aria-pressed", String(review));
    populate();
  };
  root.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const next = visible[visible.indexOf(selected) + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) {
        select(next);
        if (list.contains(document.activeElement)) rows.get(next).focus({ preventScroll: true });
      }
    } else if (e.key === "+" || e.key === "=") plus.click();
    else if (e.key === "-") minus.click();
    else if (e.key === "0") reset.click();
    else return;
    e.preventDefault();
  };
  populate();
  const observer = new ResizeObserver(() => center(false));
  observer.observe(view);
  return () => {
    observer.disconnect();
    root.remove();
  };
}
