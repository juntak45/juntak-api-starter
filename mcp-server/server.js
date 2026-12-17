#!/usr/bin/env node
// Juntak Labs MCP Server (stdio JSON-RPC 2.0, zero external dependencies, Node >= 18).
// Connects Claude Desktop, Cursor, Windsurf, and custom MCP clients to live https://juntaklabs.com/api/v1/* endpoints.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const API_BASE = String(process.env.JUNTAK_API_BASE || "https://juntaklabs.com").replace(/\/+$/, "");
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "juntak_parse_document",
    description:
      "Parse a PDF, HWPX, DOCX, XLSX, or scanned image (up to 4 MB) into structured Markdown, table counts, and cell coordinates using Juntak Labs DP-Bench #1 parser.",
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
    name: "juntak_compare_documents",
    description:
      "Compare two revisions of a contract, invoice, purchase order, or policy (PDF, DOCX, HWPX, TXT, MD) and return changed amounts, dates, and clauses.",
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
      "JUNTAK_API_KEY environment variable is not set. Issue a free API key (200 requests/month, no card) at https://juntaklabs.com/en/developers#api-key"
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
      `File exceeds the 4 MB public API gateway limit (${(stat.size / (1024 * 1024)).toFixed(2)} MB). Split pages or contact founder@juntaklabs.com for larger files.`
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

async function handleTool(name, args = {}) {
  const apiKey = requireApiKey();
  const authHeaders = { "X-API-Key": apiKey };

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
    const res = await fetch(`${API_BASE}/api/v1/parse`, { method: "POST", headers: authHeaders, body: fd });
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
    const res = await fetch(`${API_BASE}/api/v1/tables?output=${output}&lang=${lang}`, {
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

  if (name === "juntak_compare_documents") {
    const oldF = readLocalFile(args.old_file_path);
    const newF = readLocalFile(args.new_file_path);
    const fd = new FormData();
    fd.append("old_file", new Blob([oldF.bytes]), oldF.name);
    fd.append("new_file", new Blob([newF.bytes]), newF.name);
    if (args.playbook_id) fd.append("playbook_id", String(args.playbook_id));
    const res = await fetch(`${API_BASE}/api/v1/diff`, { method: "POST", headers: authHeaders, body: fd });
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

  if (name === "juntak_audit_redaction") {
    const f = readLocalFile(args.file_path);
    const fd = new FormData();
    fd.append("file", new Blob([f.bytes]), f.name);
    const res = await fetch(`${API_BASE}/api/v1/redact/audit`, { method: "POST", headers: authHeaders, body: fd });
    if (!res.ok) throw new Error(`API ${res.status}: ${await parseErrorDetail(res)}`);
    const data = await res.json();
    return { text: JSON.stringify({ ...data, quota: quotaInfo(res.headers) }, null, 2) };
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
  // Notifications have no id and expect no reply
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "juntak-mcp-server", version: "1.0.0" },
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
