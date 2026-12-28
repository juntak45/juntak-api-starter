# Juntak Labs Document Intelligence MCP Server (`juntak-mcp`)

[![juntak-mcp-server MCP server](https://glama.ai/mcp/servers/juntak45/juntak-api-starter/badges/score.svg)](https://glama.ai/mcp/servers/juntak45/juntak-api-starter)

Zero-dependency Model Context Protocol (MCP) server connecting Claude Desktop, Cursor, Windsurf, and custom agents to the **Juntak Labs Document Intelligence REST API v1.2.0** — coordinate-verified parsing for PDF, HWPX, DOCX, XLSX, and scans, structured JSON extraction, deterministic math and tamper verification, contract diff, fake-redaction audit and burn-in, multi-document binder split, and lossless HWPX/PDF form fill.

## Quick Install (`npx -y juntak-mcp`)

Requires Node.js 18+. Zero dependencies.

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

## Tools Included (12 Tools in v1.2.0)

| Tool | Endpoint | What it does |
| --- | --- | --- |
| `juntak_parse_document` | `POST /api/v1/parse` | Parse PDF, HWPX, DOCX, XLSX, or scanned images into Markdown, structured tables, cell-level `source_bbox` coordinates, and `quality_summary` |
| `juntak_extract_tables_excel` | `POST /api/v1/tables` | Convert bank statements, invoices, and merged tables directly into a multi-sheet `.xlsx` file or JSON |
| `juntak_list_extract_presets` | `GET /api/v1/extract/presets` | List built-in structured extraction presets and JSON Schemas (no API key required) |
| `juntak_extract_structured` | `POST /api/v1/extract` | Extract validated JSON fields using a built-in preset and/or custom JSON Schema with field-level source citations |
| `juntak_verify_document` | `POST /api/v1/verify` | Run deterministic arithmetic cross-checks, balance verification, and fake-redaction or edit tamper screening |
| `juntak_compare_documents` | `POST /api/v1/diff` | Compare two contract, invoice, or policy revisions (PDF, DOCX, HWPX) with automatic async 202 polling to isolate changed amounts, dates, and clauses |
| `juntak_audit_redaction` | `POST /api/v1/redact/audit` | Audit a PDF for hidden selectable text underneath fake black boxes and leaked document metadata |
| `juntak_redact_pii` | `POST /api/v1/redact` | Detect (`mode: "scan"`) or permanently burn-in redact PII with SHA-256 verification headers |
| `juntak_split_binder` | `POST /api/v1/split` | Split a multi-document PDF binder (up to 50 pages) into typed sub-documents with optional per-segment base64 PDF slices |
| `juntak_inspect_form` | `POST /api/v1/fill/inspect` | Inspect fillable fields, table slots, and checkbox metadata in `.hwpx` or `.pdf` templates before filling |
| `juntak_fill_form` | `POST /api/v1/fill` | Fill `.hwpx` or `.pdf` form templates while preserving layout, writing the filled binary to disk or returning JSON plus `X-Fill-Report` |
| `juntak_get_usage` | `GET /api/v1/usage` | Check monthly free or paid quota |

## 1. Get a Free API Key (1,000 requests/month, no card)

Visit [https://juntaklabs.com/en/developers#api-key](https://juntaklabs.com/en/developers#api-key) or call:

```bash
curl -X POST https://juntaklabs.com/api/v1/keys \
  -H "Content-Type: application/json" \
  -d '{"email":"you@company.com"}'
```

Machine-readable auth and key rotation instructions for agents: https://juntaklabs.com/auth.md

## 2. Or Run Directly From Source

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

- Parse + Cell BBox Playground: https://juntaklabs.com/parse?lang=en
- Public Failure-Case Challenge: https://juntaklabs.com/challenge
- Compare Two PDF Contracts: https://juntaklabs.com/compare-pdf-contracts
- PDF Fake Redaction Checker: https://juntaklabs.com/pdf-redaction-checker
- Bank Statement PDF to Excel: https://juntaklabs.com/bank-statement-to-excel
- PDF Invoice to Excel: https://juntaklabs.com/invoice-to-excel
- All Competitor Comparisons: https://juntaklabs.com/alternatives
- OpenAPI 3.1 Spec: https://juntaklabs.com/openapi.json
- Agent Auth Guide: https://juntaklabs.com/auth.md
- llms.txt: https://juntaklabs.com/llms.txt
