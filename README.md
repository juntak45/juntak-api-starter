# Juntak Labs API Starter (n8n Workflows + MCP Server)

Zero-dependency **MCP server** (Claude Desktop, Cursor, Windsurf) and **importable n8n workflow JSON templates** for the [Juntak Labs Document API](https://juntaklabs.com/en/developers) — deterministic-first PDF/HWPX/DOCX parsing with clickable PDFium cell coordinates (`source_bbox`), single-call table-to-Excel (`.xlsx`) export, side-by-side contract revision diff, and permanent PII redaction/leak audit.

![Clicking extracted table cells highlights exact source_bbox coordinates on the original PDF](assets/bbox-highlight-demo.gif)

*Live capture from [juntaklabs.com/parse?lang=en](https://juntaklabs.com/parse?lang=en): clicking any extracted table cell jumps to its exact coordinate on the original PDF.*

---

## What Is Included

### 1. Importable n8n Workflow Templates (`n8n-templates/`)
Standard `HTTP Request` nodes only — no custom community node install required.

| Template | Endpoint | What It Does |
| --- | --- | --- |
| [`01-pdf-invoice-bank-to-excel.json`](n8n-templates/01-pdf-invoice-bank-to-excel.json) | `POST /api/v1/tables?output=xlsx` | Receive binary PDF/scan bank statements or invoices via Webhook (or Gmail/Drive trigger) and output a clean multi-sheet `.xlsx` workbook (with `Source_Index` and CWE-1236 formula neutralization). Switch to `?output=json` to loop rows into Google Sheets or Airtable. |
| [`02-contract-invoice-diff-alert.json`](n8n-templates/02-contract-invoice-diff-alert.json) | `POST /api/v1/diff` | Compare `old_file` and `new_file` (PDF, DOCX, or HWPX) and format only changed dollar amounts, dates, and clauses into a Slack or email alert payload. |

**Import into n8n:**
1. Download either `.json` file from `n8n-templates/`.
2. In n8n, open **Workflows -> Import from File**.
3. Set header `Authorization: Bearer YOUR_API_KEY` (or swap the HTTP Request URL for any parser endpoint you self-host).

---

### 2. Zero-Dependency MCP Server (`mcp-server/`)
Requires **Node.js 18+** (`npm install` not needed). Exposes 6 tools over stdio JSON-RPC:

- `juntak_parse_document` (`POST /api/v1/parse`)
- `juntak_extract_tables_excel` (`POST /api/v1/tables`)
- `juntak_compare_documents` (`POST /api/v1/diff`)
- `juntak_redact_pii` (`POST /api/v1/redact`)
- `juntak_audit_redaction` (`POST /api/v1/redact/audit`)
- `juntak_get_usage` (`GET /api/v1/usage`)

Add to Claude Desktop, Cursor, or Windsurf:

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

Run the included self-test:
```bash
node mcp-server/test-mcp.mjs
```

---

## Free Test API Key (200 Requests/Month, No Card)

Generate an instant free key at [juntaklabs.com/en/developers#api-key](https://juntaklabs.com/en/developers#api-key) or via cURL:

```bash
curl -X POST https://juntaklabs.com/api/v1/keys \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@company.com"}'
```

## No-Login Browser Tools & Specs

- **Parse + Cell BBox Playground:** https://juntaklabs.com/parse?lang=en
- **Bank Statement PDF to Excel:** https://juntaklabs.com/bank-statement-to-excel
- **Invoice PDF to Excel:** https://juntaklabs.com/invoice-to-excel
- **Compare Two PDF Contracts:** https://juntaklabs.com/compare-pdf-contracts
- **PDF Fake Redaction Leak Checker:** https://juntaklabs.com/pdf-redaction-checker
- **OpenAPI 3.1 Spec:** https://juntaklabs.com/openapi.json
- **LLM Discovery (`llms.txt`):** https://juntaklabs.com/llms.txt

## License

MIT — see [LICENSE](LICENSE).
