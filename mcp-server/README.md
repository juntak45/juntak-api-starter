# Juntak Labs Document Diff, Redaction Audit & Parse MCP Server (`juntak-mcp-server`)

Zero-dependency Model Context Protocol (MCP) server connecting Claude Desktop, Cursor, Windsurf, and custom agents to the **Juntak Labs Document Intelligence REST API** (ranked #1 on DP-Bench across all metrics and #1 on MPDocBench-Parse).

## Tools Included

| Tool | Endpoint | What it does |
| --- | --- | --- |
| `juntak_compare_documents` | `POST /api/v1/diff` | Compare two contract, invoice, or policy revisions (PDF, DOCX, HWPX) and isolate changed amounts, dates, and clauses |
| `juntak_audit_redaction` | `POST /api/v1/redact/audit` | Audit a PDF for hidden selectable text underneath fake black boxes and leaked document metadata |
| `juntak_redact_pii` | `POST /api/v1/redact` | Detect (`mode: "scan"`) or permanently burn-in redact PII with SHA-256 verification headers |
| `juntak_extract_tables_excel` | `POST /api/v1/tables` | Convert bank statements, invoices, and merged tables directly into a multi-sheet `.xlsx` file or JSON |
| `juntak_parse_document` | `POST /api/v1/parse` | Parse PDF, HWPX, DOCX, XLSX, or scanned images into Markdown, tables, and cell coordinates |
| `juntak_get_usage` | `GET /api/v1/usage` | Check monthly free or paid quota |

## 1. Get a Free API Key (200 requests/month, no card)

Visit [https://juntaklabs.com/en/developers#api-key](https://juntaklabs.com/en/developers#api-key) or call:

```bash
curl -X POST https://juntaklabs.com/api/v1/keys \
  -H "Content-Type: application/json" \
  -d '{"email":"you@company.com"}'
```

## 2. Configure in Claude Desktop, Cursor, or Windsurf

Requires Node.js 18+. Zero `npm install` needed.

```json
{
  "mcpServers": {
    "juntak-labs": {
      "command": "node",
      "args": ["/path/to/juntak-api-starter/mcp-server/server.js"],
      "env": {
        "JUNTAK_API_KEY": "jtk_live_your_key_here"
      }
    }
  }
}
```

## Live Browser Tools and Specs

- Compare Two PDF Contracts: https://juntaklabs.com/compare-pdf-contracts
- PDF Fake Redaction Checker: https://juntaklabs.com/pdf-redaction-checker
- Bank Statement PDF to Excel: https://juntaklabs.com/bank-statement-to-excel
- PDF Invoice to Excel: https://juntaklabs.com/invoice-to-excel
- OpenAPI 3.1 Spec: https://juntaklabs.com/openapi.json
- llms.txt: https://juntaklabs.com/llms.txt
