# Juntak Labs MCP Server & n8n Templates (Contract Diff, Redaction Audit & Document Parse)

[![juntak-mcp-server MCP server](https://glama.ai/mcp/servers/juntak45/juntak-api-starter/badges/score.svg)](https://glama.ai/mcp/servers/juntak45/juntak-api-starter)

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-juntak45-juntak-api-starter-c0d88aa0/badge.svg)](https://www.tensorblock.co/mcp/servers/github-juntak45-juntak-api-starter-c0d88aa0)

Zero-dependency **MCP server** (Claude Desktop, Cursor, Windsurf) and **importable n8n workflow JSON templates** for the [Juntak Labs Document API](https://juntaklabs.com/en/developers) — self-serve **contract and PDF revision diff** with clickable page coordinates, **PDF fake-redaction hidden-text leak audit and permanent pixel burn-in** with SHA-256 verification headers, and **coordinate-verified PDF, scan, and HWPX table-to-Excel extraction** (ranked #1 on DP-Bench across all metrics and #1 on MPDocBench-Parse).

![Clicking extracted table cells highlights exact source_bbox coordinates on the original PDF](assets/bbox-highlight-demo.gif)

*Live capture from [juntaklabs.com/parse?lang=en](https://juntaklabs.com/parse?lang=en): clicking any extracted table cell jumps to its exact coordinate on the original PDF.*

---

## What Is Included

### 1. Zero-Dependency MCP Server (`mcp-server/` + root `Dockerfile`)
Requires **Node.js 18+** (`npm install` not needed) or runs directly via the included `Dockerfile`. Exposes 6 tools over stdio JSON-RPC:

- `juntak_compare_documents` (`POST /api/v1/diff`): Compare two contract, invoice, or policy revisions (PDF, DOCX, HWPX) and isolate changed amounts, dates, and clauses
- `juntak_audit_redaction` (`POST /api/v1/redact/audit`): Detect hidden selectable text underneath fake black boxes and leaked PDF metadata
- `juntak_redact_pii` (`POST /api/v1/redact`): Scan or permanently burn-in redact PII with SHA-256 verification headers
- `juntak_extract_tables_excel` (`POST /api/v1/tables`): Convert bank statements, invoices, and merged tables directly into a multi-sheet `.xlsx` file or JSON
- `juntak_parse_document` (`POST /api/v1/parse`): Parse PDF, HWPX, DOCX, XLSX, or scanned images into Markdown, tables, and cell coordinates
- `juntak_get_usage` (`GET /api/v1/usage`): Check monthly free or paid quota

Add to Claude Desktop, Cursor, or Windsurf in one line via npm (`npx -y juntak-mcp`):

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

## Free Test API Key (200 Requests/Month, No Card)

Generate an instant free key at [juntaklabs.com/en/developers#api-key](https://juntaklabs.com/en/developers#api-key) or via cURL:

```bash
curl -X POST https://juntaklabs.com/api/v1/keys \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@company.com"}'
```

## No-Login Browser Tools & Specs

- **Compare Two PDF Contracts:** https://juntaklabs.com/compare-pdf-contracts
- **PDF Fake Redaction Leak Checker:** https://juntaklabs.com/pdf-redaction-checker
- **Parse + Cell BBox Playground:** https://juntaklabs.com/parse?lang=en
- **Bank Statement PDF to Excel:** https://juntaklabs.com/bank-statement-to-excel
- **Invoice PDF to Excel:** https://juntaklabs.com/invoice-to-excel
- **OpenAPI 3.1 Spec:** https://juntaklabs.com/openapi.json
- **LLM Discovery (`llms.txt`):** https://juntaklabs.com/llms.txt

## Glama MCP Directory & Online Inspector

[![juntak-mcp-server MCP server](https://glama.ai/mcp/servers/juntak45/juntak-api-starter/badges/card.svg)](https://glama.ai/mcp/servers/juntak45/juntak-api-starter)

Browse this server on [Glama MCP Servers](https://glama.ai/mcp/servers/juntak45/juntak-api-starter) to review its exposed tools and quality score, or test it online with [Glama MCP Inspector](https://glama.ai/mcp/inspector) before installing locally.

## License

MIT — see [LICENSE](LICENSE).
