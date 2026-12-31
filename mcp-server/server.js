#!/usr/bin/env node
// Juntak Labs MCP Server v1.2.1 (stdio JSON-RPC 2.0, zero external dependencies, Node >= 18).
// Connects Claude Desktop, Cursor, Windsurf, and custom MCP clients to live https://juntaklabs.com/api/v1/* endpoints.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const API_BASE = String(process.env.JUNTAK_API_BASE || "https://juntaklabs.com").replace(/\/+$/, "");
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const PROTOCOL_VERSION = "2024-11-05";
const SERVER_VERSION = "1.2.1";

const TOOLS = [
  {
    name: "juntak_parse_document",
    description:
      "Parse a PDF, HWPX, DOCX, XLSX, or scanned image (up to 4 MB) into structured Markdown, table counts, and cell coordinates.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Absolute or relative local path to the document file." },
        max_markdown_chars: {
          type: "integer",
          minimum: 500,
          maximum: 50000,
          default: 12000,
          description: "Maximum Markdown characters returned in tool output to keep context concise.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_extract_tables_excel",
    description:
      "Extract merged tables from a PDF, bank statement, invoice, HWPX, or image directly into a multi-sheet .xlsx Excel file on disk (or structured JSON).",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the input document (up to 4 MB)." },
        output: {
          type: "string",
          enum: ["xlsx", "json"],
          default: "xlsx",
          description: "Return a saved .xlsx workbook (default) or structured JSON tables.",
        },
        output_path: {
          type: "string",
          description: "Optional destination path for the .xlsx file when output is 'xlsx'. Defaults to <input_stem>_tables.xlsx.",
        },
        lang: { type: "string", enum: ["en", "ko", "ja"], default: "en" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_list_extract_presets",
    description:
      "List available structured extraction presets (tax invoices, invoices, purchase orders, quotations, receipts, delivery notes, bills of lading, and business registrations across KO, JA, and EN). Requires no API key.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_extract_structured",
    description:
      "Extract structured JSON fields and line items from a document using a preset or custom JSON schema, returning per-field source_bbox coordinates, confidence, needs_review flags, and arithmetic checks.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the input document (up to 4 MB)." },
        preset: {
          type: "string",
          description: "Optional extraction preset name from juntak_list_extract_presets (provide preset or schema).",
        },
        schema: {
          type: "object",
          description: "Optional custom JSON Schema object describing fields to extract (provide preset or schema).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_verify_document",
    description:
      "Run deterministic single-document integrity verification: arithmetic subtotal and balance checks, fake-redaction hidden text leaks, opaque whiteout patches, font anomalies, and revision history checks.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the PDF, HWPX, DOCX, XLSX, or image file (up to 4 MB)." },
        preset: { type: "string", description: "Optional verification preset." },
        document_type: { type: "string", description: "Optional document type hint (e.g. invoice, bank_statement, financial_statement)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_compare_documents",
    description:
      "Compare two revisions of a contract, invoice, purchase order, or policy (PDF, DOCX, HWPX, TXT, MD) and return changed amounts, dates, and clauses with page coordinates.",
    inputSchema: {
      type: "object",
      required: ["old_file_path", "new_file_path"],
      properties: {
        old_file_path: { type: "string", description: "Local path to the baseline (older) document." },
        new_file_path: { type: "string", description: "Local path to the revised (newer) document." },
        playbook_id: {
          type: "string",
          description: "Optional checklist playbook (auto, en_msa_standard, kr_b2b_standard, ja_standard_checklist, maritime_charterparty_rider).",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_audit_redaction",
    description:
      "Audit a PDF for hidden selectable text underneath fake black boxes and leaked metadata before publishing or sharing.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the PDF file to audit (up to 4 MB)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_redact_pii",
    description:
      "Detect or permanently burn-in redact personal data (PII) from a PDF or image and save the redacted file with SHA-256 verification headers.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the PDF or image to redact (up to 4 MB)." },
        mode: {
          type: "string",
          enum: ["apply", "scan"],
          default: "apply",
          description: "'apply' burns in redactions and writes output file; 'scan' returns detected PII JSON without modifying the file.",
        },
        output_path: {
          type: "string",
          description: "Optional path to save the redacted PDF when mode='apply'. Defaults to <input_stem>_redacted.pdf.",
        },
        preset: {
          type: "string",
          enum: ["gdpr_en", "us_hipaa", "kr_general", "jp_appi", "hk_pdpo"],
          default: "gdpr_en",
        },
        custom_terms: {
          type: "array",
          items: { type: "string" },
          description: "Optional custom strings or identifiers to redact.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_split_binder",
    description:
      "Split and classify a multi-document PDF binder (up to 50 pages, 4 MB) into individual logical document page ranges and types.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the multi-document PDF binder." },
        categories: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of expected document category labels.",
        },
        mode: {
          type: "string",
          default: "auto",
          description: "Split mode (default: 'auto').",
        },
        include_pdf_slices: {
          type: "boolean",
          default: false,
          description: "If true, include base64-encoded split PDF slices in the JSON response.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_inspect_form",
    description:
      "Inspect fillable fields, table cell labels, placeholders, and checkboxes inside a Korean .hwpx form or AcroForm .pdf before filling.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the .hwpx or .pdf form template (up to 4 MB)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_fill_form",
    description:
      "Losslessly fill a Korean .hwpx form or AcroForm .pdf while preserving original formatting, returning the saved filled file and round-trip fill report.",
    inputSchema: {
      type: "object",
      required: ["file_path"],
      properties: {
        file_path: { type: "string", description: "Local path to the .hwpx or .pdf form template (up to 4 MB)." },
        values: {
          type: "object",
          description: "Flat key-value map of field labels or placeholders to scalar replacement values.",
        },
        by_cell: {
          type: "array",
          items: { type: "object" },
          description: "Optional HWPX cell-index write targets for table cells.",
        },
        flatten: {
          type: "boolean",
          default: false,
          description: "For PDF AcroForms only: flatten filled fields into static page graphics.",
        },
        output: {
          type: "string",
          enum: ["file", "json"],
          default: "file",
          description: "'file' writes the filled .hwpx or .pdf to disk (default); 'json' returns JSON metadata and base64 payload.",
        },
        output_path: {
          type: "string",
          description: "Optional destination path when output='file'. Defaults to <input_stem>_filled<ext>.",
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "juntak_get_usage",
    description: "Check remaining monthly API quota for the configured JUNTAK_API_KEY.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
];

function requireApiKey() {
  const key = String(process.env.JUNTAK_API_KEY || "").trim();
  if (!key) {
    throw new Error(
      "JUNTAK_API_KEY environment variable is not set. Issue a free API key (1,000 requests/month, no card) at https://juntaklabs.com/en/developers#api-key"
    );
  }
  return key;
}

function readLocalFile(filePath) {
  const resolved = path.resolve(String(filePath || ""));
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Path is not a file: ${resolved}`);
  }
  if (stat.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File exceeds the 4 MB direct API gateway limit (${(stat.size / (1024 * 1024)).toFixed(2)} MB). Use chunked async uploads (/api/v1/uploads + /api/v1/jobs, up to 50 MB) or contact founder@juntaklabs.com.`
    );
  }
  return {
    resolved,
    name: path.basename(resolved),
    bytes: fs.readFileSync(resolved),
  };
}

function quotaInfo(headers) {
  const used = headers.get("x-juntak-used");
  const limit = headers.get("x-juntak-limit");
  const remaining = headers.get("x-juntak-remaining");
  if (!limit) return undefined;
  return { used: Number(used), limit: Number(limit), remaining: Number(remaining) };
}

async function parseErrorDetail(res) {
  const txt = await res.text().catch(() => "");
  try {
    const j = JSON.parse(txt);
    return j.detail || j.error?.detail || txt.slice(0, 300);
  } catch {
    return txt.slice(0, 300) || `HTTP ${res.status}`;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const waitSeconds = (response, otherwise) => Number(response.headers.get("retry-after")) || otherwise;

// A long document answers with a receipt after 20 seconds, so no request has to outlive its connection. The document is
// read on meanwhile, and a look that fails is repeated. Nothing is uploaded or counted twice.
async function readDocument(url, init) {
  const headers = { ...init.headers, Prefer: "respond-async, wait=20" };
  let response = await fetch(url, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(120000) });
  if (response.status !== 202) return response;
  const receipt = await response.json();
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(receipt.job_id)) throw new Error("Invalid document job receipt.");
  // Rebuild the URL locally. Never forward a key to a host supplied in a receipt.
  const query = new URLSearchParams(new URL(url).search);
  query.set("direct", "1");
  const poll = API_BASE + "/api/v1/jobs/" + receipt.job_id + "?" + query;
  const deadline = Date.now() + 10 * 60000;
  let wait = waitSeconds(response, 2);
  let missed = 0;
  let body;
  while (missed < 6 && Date.now() + wait * 1000 < deadline) {
    await sleep(Math.max(100, wait * 1000));
    try {
      response = await fetch(poll, { headers: init.headers, redirect: "error", signal: AbortSignal.timeout(60000) });
      // An answer that breaks off on its way counts as a look that failed.
      body = await response.arrayBuffer();
    } catch {
      missed += 1;
      wait = 5;
      continue;
    }
    const failed = response.headers.get("x-juntak-job-status") === "failed";
    const again = response.status === 202 || response.status === 429 || response.status >= 500;
    const answer = () => new Response(body, { status: response.status, headers: response.headers });
    if (failed || !again) return answer();
    missed = response.status === 202 ? 0 : missed + 1;
    wait = waitSeconds(response, response.status === 202 ? 2 : 5);
    // The end of a monthly quota does not pass while somebody waits.
    if (response.status === 429 && Date.now() + wait * 1000 >= deadline) return answer();
  }
  throw new Error("The document is not finished yet. Its result can be fetched later with GET " + poll);
}

async function handleTool(name, args = {}) {
  if (name === "juntak_list_extract_presets") {
    const res = await fetch(`${API_BASE}/api/v1/extract/presets`);
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify(data, null, 2) };
  }

  const apiKey = requireApiKey();
  const authHeaders = { "X-API-Key": apiKey, "User-Agent": "juntak-mcp" };

  if (name === "juntak_get_usage") {
    const res = await fetch(`${API_BASE}/api/v1/usage`, { headers: authHeaders });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify(data, null, 2) };
  }

  if (name === "juntak_parse_document") {
    const f = readLocalFile(args.file_path);
    const maxChars = Math.min(50000, Math.max(500, Number(args.max_markdown_chars || 12000)));
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    const res = await readDocument(`${API_BASE}/api/v1/parse`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    const pages = Array.isArray(data.pages) ? data.pages : [];
    const tableCount = pages.reduce((acc, p) => acc + (Array.isArray(p?.tables) ? p.tables.length : 0), 0);
    const md = String(data.markdown || "");
    const truncated = md.length > maxChars;
    const summary = {
      filename: data.filename || f.name,
      page_count: data.page_count ?? pages.length,
      table_count: tableCount,
      quality_summary: data.quality_summary,
      markdown_truncated: truncated,
      quota: quotaInfo(res.headers),
      markdown: truncated ? md.slice(0, maxChars) + "\n...[truncated]" : md,
    };
    return { text: JSON.stringify(summary, null, 2) };
  }

  if (name === "juntak_extract_tables_excel") {
    const f = readLocalFile(args.file_path);
    const output = args.output === "json" ? "json" : "xlsx";
    const lang = ["en", "ko", "ja"].includes(args.lang) ? args.lang : "en";
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    const res = await readDocument(`${API_BASE}/api/v1/tables?output=${output}&lang=${lang}`, {
      method: "POST",
      headers: authHeaders,
      body: fd,
    });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    if (output === "json") {
      const data = await res.json();
      return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const parsedPath = path.parse(f.resolved);
    const outPath = path.resolve(args.output_path || path.join(parsedPath.dir, `${parsedPath.name}_tables.xlsx`));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return {
      text: JSON.stringify(
        {
          saved_xlsx_path: outPath,
          bytes: buf.length,
          quota: quotaInfo(res.headers),
        },
        null,
        2
      ),
    };
  }

  if (name === "juntak_extract_structured") {
    const f = readLocalFile(args.file_path);
    if (!args.preset && !args.schema) {
      throw new Error("Provide either 'preset' or 'schema' for juntak_extract_structured.");
    }
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    if (args.preset) fd.append("preset", String(args.preset));
    if (args.schema) fd.append("schema", JSON.stringify(args.schema));
    const res = await readDocument(`${API_BASE}/api/v1/extract`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_verify_document") {
    const f = readLocalFile(args.file_path);
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    if (args.preset) fd.append("preset", String(args.preset));
    if (args.document_type) fd.append("document_type", String(args.document_type));
    const res = await fetch(`${API_BASE}/api/v1/verify`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_compare_documents") {
    const oldF = readLocalFile(args.old_file_path);
    const newF = readLocalFile(args.new_file_path);
    const fd = new FormData();
    fd.append("old_file", new Blob([oldF.bytes]), oldF.name);
    fd.append("new_file", new Blob([newF.bytes]), newF.name);
    if (args.playbook_id) fd.append("playbook_id", String(args.playbook_id));
    let res = await fetch(`${API_BASE}/api/v1/diff`, { method: "POST", headers: authHeaders, body: fd });
    if (res.status === 202) {
      const queued = await res.json();
      const jobId = queued?.job_id;
      if (!jobId) {
        return { text: JSON.stringify({ ...queued, quota: quotaInfo(res.headers) }, null, 2) };
      }
      for (let attempt = 0; attempt < 45; attempt++) {
        const retrySec = Number(res.headers.get("retry-after") || queued.retry_after || 2);
        await sleep(Math.min(5000, Math.max(250, retrySec * 1000)));
        res = await fetch(`${API_BASE}/api/v1/diff?job_id=${encodeURIComponent(jobId)}`, { headers: authHeaders });
        if (res.status === 202) continue;
        break;
      }
    }
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_audit_redaction") {
    const f = readLocalFile(args.file_path);
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    const res = await fetch(`${API_BASE}/api/v1/redact/audit`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_redact_pii") {
    const f = readLocalFile(args.file_path);
    const mode = args.mode === "scan" ? "scan" : "apply";
    const preset = String(args.preset || "gdpr_en");
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    fd.append("preset", preset);
    if (Array.isArray(args.custom_terms) && args.custom_terms.length > 0) {
      fd.append("custom_terms", JSON.stringify(args.custom_terms));
    }
    const qs = mode === "scan" ? "?mode=scan" : "?mode=apply&download=1";
    const res = await fetch(`${API_BASE}/api/v1/redact${qs}`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    if (mode === "scan") {
      const data = await res.json();
      return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const parsedPath = path.parse(f.resolved);
    const outPath = path.resolve(args.output_path || path.join(parsedPath.dir, `${parsedPath.name}_redacted.pdf`));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return {
      text: JSON.stringify(
        {
          saved_redacted_path: outPath,
          bytes: buf.length,
          redaction_total: res.headers.get("x-redaction-total"),
          residual_hits: res.headers.get("x-redaction-residual-hits"),
          metadata_clean: res.headers.get("x-redaction-metadata-clean"),
          receipt_sha256: res.headers.get("x-redaction-receipt-sha256"),
          quota: quotaInfo(res.headers),
        },
        null,
        2
      ),
    };
  }

  if (name === "juntak_split_binder") {
    const f = readLocalFile(args.file_path);
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    if (Array.isArray(args.categories) && args.categories.length > 0) {
      fd.append("categories", JSON.stringify(args.categories));
    }
    if (args.mode) fd.append("mode", String(args.mode));
    if (args.include_pdf_slices) fd.append("include_pdf_slices", "true");
    const res = await fetch(`${API_BASE}/api/v1/split`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_inspect_form") {
    const f = readLocalFile(args.file_path);
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    const res = await fetch(`${API_BASE}/api/v1/fill/inspect`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
  }

  if (name === "juntak_fill_form") {
    const f = readLocalFile(args.file_path);
    const hasValues = args.values && typeof args.values === "object" && Object.keys(args.values).length > 0;
    const hasCells = Array.isArray(args.by_cell) && args.by_cell.length > 0;
    if (!hasValues && !hasCells) {
      throw new Error("Provide 'values' (key-value map) and/or 'by_cell' (for HWPX) in juntak_fill_form.");
    }
    const output = args.output === "json" ? "json" : "file";
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    fd.append("values", JSON.stringify(hasValues ? args.values : {}));
    if (hasCells) fd.append("by_cell", JSON.stringify(args.by_cell));
    if (args.flatten) fd.append("flatten", "true");
    fd.append("output", output);
    const qs = output === "json" ? "?output=json" : "";
    const res = await fetch(`${API_BASE}/api/v1/fill${qs}`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    if (output === "json") {
      const data = await res.json();
      return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const parsedPath = path.parse(f.resolved);
    const outPath = path.resolve(args.output_path || path.join(parsedPath.dir, `${parsedPath.name}_filled${parsedPath.ext}`));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    let fillReport = res.headers.get("x-fill-report");
    if (fillReport) {
      try {
        fillReport = JSON.parse(fillReport);
      } catch {
        // keep raw string
      }
    }
    return {
      text: JSON.stringify(
        {
          saved_filled_path: outPath,
          bytes: buf.length,
          fill_report: fillReport,
          quota: quotaInfo(res.headers),
        },
        null,
        2
      ),
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "juntak-mcp-server", version: SERVER_VERSION },
        },
      });
      return;
    }
    if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      try {
        const out = await handleTool(toolName, toolArgs);
        send({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: out.text }], isError: false },
        });
      } catch (err) {
        send({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: String(err?.message || err) }], isError: true },
        });
      }
      return;
    }
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: String(err?.message || err) },
    });
  }
});
