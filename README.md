# Juntak Labs MCP Server, BBox UI Kit & n8n Templates (Document AI v1.2.0)

[![juntak-mcp-server MCP server](https://glama.ai/mcp/servers/juntak45/juntak-api-starter/badges/score.svg)](https://glama.ai/mcp/servers/juntak45/juntak-api-starter)

Coordinate-verified document parsing, structured extraction, contract revision diff, deterministic math verification, PDF fake-redaction burn-in, binder splitting, and lossless `.hwpx` / `.pdf` form filling — shipped as a zero-dependency **MCP server** (`npx -y juntak-mcp`), **5.2 KB MIT PDF BBox Viewer**, and **n8n workflow templates** for [Juntak Labs API v1.2.0](https://juntaklabs.com/en/developers).

![Clicking extracted table cells highlights exact source_bbox coordinates on the original PDF](assets/bbox-highlight-demo.gif)

*Live capture from [juntaklabs.com/parse?lang=en](https://juntaklabs.com/parse?lang=en) (no login required): click any extracted table cell to jump straight to its exact coordinate on the original PDF.*

---

## Benchmarks & East Asia Head-to-Head Results

| Benchmark / Real Document | Juntak Labs | Reference / Comparison | Build |
| --- | --- | --- | --- |
| **RD-TableBench** (1,000 scanned tables, official grader) | **91.47%** Cloud HA / **85.90%** Offline `$0` (CJK **92.20%**) | Reducto `90.24%` / Azure `82.69%`, AWS `80.90%`, Google `64.61%` | Next (Release G) |
| **ParseBench v2** (4,317 tasks, official grader) | **89.15%** overall (**91.61%** charts) | Reducto `88.56%` / Claude Opus charts `74.2%`, Gemini `68.2%` | Next (Release G) |
| **olmOCR-bench** (1,403 PDFs, official grader) | **83.3%** | `olmOCR-2` `82.4%` | Next (Release G) |
| **DP-Bench** (200 pages, tables & reading order) | **TEDS 98.69%**, NID **97.70%** (local standard `98.38%`) | ~71% of mixed pages resolved locally at `$0` external API | **Live (Release F)** |
| **Japan e-Gov vertical Labor Standards Act** | **0.35s** median, **100%** statutory text + coordinates | Reducto `r-1`: `3.76s`, silently dropped 11 chars & shifted Art. 32-3 | **Live (Release F)** |
| **Korea 4-page financial statement & `.hwpx`** | **0.84s** (`144/144` cell bboxes); lossless `.hwpx` `/fill` | Reducto `r-1`: `1.45s`; major US APIs reject `.hwpx` (`HTTP 415`) | **Live (Release F)** |
| **Taiwan bilingual customs import form** | **2.65s** round-trip, 31 items + **157** cell coordinates | Leading US APIs collapsed cells or returned `0` coordinates | **Live (Release F)** |
| **Scanned binder split, fax extract & math check** | 15p split **6/6** in **6.2s** (50p in 21.8s); fax **21/21** in **4.3 to 6.2s** | `/api/v1/verify`: `0` false positives on 454 public files (`96%` catch) | **Live (Release F)** |

*Transparency note: `Live (Release F)` rows are running on `juntaklabs.com` today; `Next (Release G)` rows are evaluated with official graders on upcoming release candidates not yet deployed to production. High-accuracy modes selectively escalate hard pages to cloud VLMs; Release G offline mode runs a 1.43 GB open-weight model locally with zero external API calls.*

---

## 30-Second Quick Start (1,000 Free Requests/Month, No Card)

### 1. Get a free API key in one command (or via [web form](https://juntaklabs.com/en/developers#api-key))

```bash
curl -X POST https://juntaklabs.com/api/v1/keys \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@company.com"}'
```

Machine-readable auth and key setup guide for coding agents: [juntaklabs.com/auth.md](https://juntaklabs.com/auth.md)

### 2. Add 12 document tools to Claude Desktop, Cursor, or Windsurf

```json
{
  "mcpServers": {
    "juntak-labs": {
      "command": "npx",
      "args": ["-y", "juntak-mcp"],
      "env": {
        "JUNTAK_API_KEY": "jtk_live_your_key_here"
      }
    }
  }
}
```

### Or try immediately without an API key
- **No-login browser playground:** [juntaklabs.com/parse?lang=en](https://juntaklabs.com/parse?lang=en) (upload your own PDF, scan, or `.hwpx`)
- **Offline MIT BBox Viewer (`ui-kit/`):** `python -m http.server 8000 --bind 127.0.0.1 --directory ui-kit` -> open `http://127.0.0.1:8000/demo/`

---

## What Is Included

### 1. Zero-Dependency MCP Server (`mcp-server/` + root `Dockerfile`)
Requires **Node.js 18+** (`npm install` not needed) or runs directly via the included `Dockerfile`. Exposes **12 tools** over stdio JSON-RPC (`npx -y juntak-mcp`):

- `juntak_parse_document` (`POST /api/v1/parse`): Parse PDF, HWPX, DOCX, XLSX, or scanned images into Markdown, structured tables, cell-level `source_bbox` coordinates, and `quality_summary`
- `juntak_extract_tables_excel` (`POST /api/v1/tables`): Convert bank statements, invoices, and merged tables directly into a multi-sheet `.xlsx` file or JSON
- `juntak_list_extract_presets` (`GET /api/v1/extract/presets`): List built-in extraction presets and JSON Schemas (no API key required)
- `juntak_extract_structured` (`POST /api/v1/extract`): Extract validated JSON fields using a preset and/or custom JSON Schema with field-level source citations
- `juntak_verify_document` (`POST /api/v1/verify`): Run deterministic arithmetic cross-checks, balance checks, and fake-redaction or tamper screening
- `juntak_compare_documents` (`POST /api/v1/diff`): Compare two contract, invoice, or policy revisions (PDF, DOCX, HWPX) with automatic async 202 polling to isolate changed amounts, dates, and clauses
- `juntak_audit_redaction` (`POST /api/v1/redact/audit`): Detect hidden selectable text underneath fake black boxes and leaked PDF metadata
- `juntak_redact_pii` (`POST /api/v1/redact`): Scan or permanently burn-in redact PII with SHA-256 verification headers
- `juntak_split_binder` (`POST /api/v1/split`): Split a multi-document PDF binder (up to 50 pages) into classified segments with optional base64 PDF slices
- `juntak_inspect_form` (`POST /api/v1/fill/inspect`): Inspect fillable fields, table cells, and checkboxes in `.hwpx` or `.pdf` templates
- `juntak_fill_form` (`POST /api/v1/fill`): Fill `.hwpx` or `.pdf` templates without breaking layout, writing the output file or returning JSON with `X-Fill-Report`
- `juntak_get_usage` (`GET /api/v1/usage`): Check monthly free or paid quota

For large files over 4 MB (up to 50 MB), the REST API also exposes presigned async uploads (`POST /api/v1/uploads` and `POST /api/v1/jobs`) documented in [`openapi.json`](https://juntaklabs.com/openapi.json).

Run the included self-test:
```bash
node mcp-server/test-mcp.mjs
```

---

### 2. Importable n8n Workflow Templates (`n8n-templates/`)
Standard n8n nodes only — no custom community node install required.

| Template | Endpoint(s) | What It Does |
| --- | --- | --- |
| [`03-pdf-redaction-leak-audit-gate.json`](n8n-templates/03-pdf-redaction-leak-audit-gate.json) | `POST /api/v1/redact/audit` + `/api/v1/redact` | Automated compliance gate: audit outgoing PDFs for hidden selectable text under fake black boxes, branch via `IF`, and auto-run permanent pixel burn-in redaction with SHA-256 receipts when leaks are detected. |
| [`02-contract-invoice-diff-alert.json`](n8n-templates/02-contract-invoice-diff-alert.json) | `POST /api/v1/diff` | Compare `old_file` and `new_file` (PDF, DOCX, or HWPX) and route changed dollar amounts, dates, and clauses into a Slack or email alert payload. |
| [`01-pdf-invoice-bank-to-excel.json`](n8n-templates/01-pdf-invoice-bank-to-excel.json) | `POST /api/v1/tables?output=xlsx` | Receive binary PDF or scanned bank statements and invoices via Webhook (or Gmail/Drive trigger) and output a clean multi-sheet `.xlsx` workbook with `Source_Index` and CWE-1236 formula neutralization. |

**Import into n8n:**
1. Download any `.json` file from `n8n-templates/`.
2. In n8n, open **Workflows -> Import from File**.
3. Create an **HTTP Header Auth** credential (`Name: X-API-Key`, `Value: your key`) or configure `X-API-Key` on the HTTP Request node.

---

### 3. Open-Source PDF BBox Citation Viewer UI Kit (`ui-kit/`)

Click an extracted cell to jump to its exact box on the page, or select a box to find the matching row. The [MIT viewer](ui-kit/README.md) includes React TypeScript and dependency-free Vanilla JS, keyboard navigation, zoom and a review filter for low-confidence cells and redaction leaks.

Run `python -m http.server 8000 --bind 127.0.0.1 --directory ui-kit` and open the [offline sea waybill demo](http://127.0.0.1:8000/demo/). No key or build step required.

---

## No-Login Browser Tools & Specs

- **Parse + Cell BBox Playground:** https://juntaklabs.com/parse?lang=en
- **Public Failure-Case Challenge:** https://juntaklabs.com/challenge
- **Compare Two PDF Contracts:** https://juntaklabs.com/compare-pdf-contracts
- **PDF Fake Redaction Leak Checker:** https://juntaklabs.com/pdf-redaction-checker
- **Bank Statement PDF to Excel:** https://juntaklabs.com/bank-statement-to-excel
- **Invoice PDF to Excel:** https://juntaklabs.com/invoice-to-excel
- **OpenAPI 3.1 Spec:** https://juntaklabs.com/openapi.json
- **Agent Auth Guide (`auth.md`):** https://juntaklabs.com/auth.md
- **LLM Discovery (`llms.txt`):** https://juntaklabs.com/llms.txt

## Glama MCP Directory & Online Inspector

[![juntak-mcp-server MCP server](https://glama.ai/mcp/servers/juntak45/juntak-api-starter/badges/card.svg)](https://glama.ai/mcp/servers/juntak45/juntak-api-starter)

Browse this server on [Glama MCP Servers](https://glama.ai/mcp/servers/juntak45/juntak-api-starter) to review its exposed tools and quality score, or test it online with [Glama MCP Inspector](https://glama.ai/mcp/inspector) before installing locally.

## License

MIT — see [LICENSE](LICENSE).
