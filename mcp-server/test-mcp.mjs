// End-to-end stdio JSON-RPC test for juntak-mcp-server v1.2.1 against a local mock API server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "juntak-mcp-test-"));
const samplePdf = path.join(tmpDir, "invoice.pdf");
const samplePdf2 = path.join(tmpDir, "invoice_v2.pdf");
const sampleHwpx = path.join(tmpDir, "form.hwpx");
fs.writeFileSync(samplePdf, "%PDF-1.4\n%sample");
fs.writeFileSync(samplePdf2, "%PDF-1.4\n%sample2");
fs.writeFileSync(sampleHwpx, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]));

let diffPolls = 0;
let uploads = 0;
const delayed = new Map();
const looks = new Map();

const mock = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk.toString("latin1");
  if (req.url === "/api/v1/extract/presets") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ presets: ["invoice", "financial_statement", "kr_contract"] }));
    return;
  }
  assert.equal(req.headers["x-api-key"], "jtk_live_00000000000000000000000000000000");

  const qHeaders = {
    "x-juntak-limit": "1000",
    "x-juntak-used": "1",
    "x-juntak-remaining": "999",
  };

  if (req.url === "/api/v1/usage") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ prefix: "jtk_live_000000", plan: "free", monthly_limit: 1000, used: 1, remaining: 999 }));
    return;
  }
  if (req.method === "POST" && /^\/api\/v1\/(parse|tables|extract)(?:\?|$)/.test(req.url)) {
    assert.equal(req.headers.prefer, "respond-async, wait=20");
    uploads++;
    if (body.includes("%quota")) {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "864000", ...qHeaders });
      return res.end(JSON.stringify({ code: "quota_exceeded", detail: "Monthly quota of 1000 requests reached." }));
    }
    const id = String(delayed.size + 1).padStart(32, "0");
    delayed.set(id, req.url);
    if (body.includes("%shaky")) looks.set(id, [
      (req) => req.socket.destroy(),
      (_, res) => { res.writeHead(503, { "retry-after": "0.1" }); res.end("{}"); },
      (_, res) => { res.writeHead(202, { "retry-after": "0.1" }); res.end("{}"); },
      (_, res) => {
        res.writeHead(200, { "content-type": "application/json", "content-length": "500" });
        res.write('{"filename":"inv', () => res.destroy());
      },
    ]);
    if (body.includes("%damaged")) looks.set(id, [(_, res) => {
      res.writeHead(500, { "content-type": "application/json", "x-juntak-job-status": "failed" });
      res.end(JSON.stringify({ code: "processing_failed", detail: "This file is damaged." }));
    }]);
    res.writeHead(202, { "retry-after": "0.1" });
    res.end(JSON.stringify({ job_id: id, poll_url: "https://example.invalid/" }));
    return;
  }
  if (req.url.startsWith("/api/v1/jobs/")) {
    const url = new URL(req.url, "http://localhost");
    const id = url.pathname.split("/").pop();
    const path = delayed.get(id);
    assert.equal(req.headers.prefer, undefined);
    assert.equal(req.method, "GET");
    assert.equal(url.searchParams.get("direct"), "1");
    url.searchParams.delete("direct");
    assert.equal(url.search, new URL(path, "http://localhost").search);
    const look = looks.get(id)?.shift();
    if (look) return look(req, res);
    req.url = path;
  }
  if (req.url === "/api/v1/parse") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ filename: "invoice.pdf", page_count: 1, markdown: "| Total | 100 |", pages: [{ page: 1, tables: [{}] }] }));
    return;
  }
  if (req.url.startsWith("/api/v1/tables")) {
    res.writeHead(200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ...qHeaders,
    });
    res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]));
    return;
  }
  if (req.url === "/api/v1/extract") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ preset: "invoice", fields: { total: { value: "100.00", source_bbox: [10, 20, 50, 35], needs_review: false } } }));
    return;
  }
  if (req.url === "/api/v1/verify") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ risk_level: "low", checks: [{ id: "arithmetic", passed: true }] }));
    return;
  }
  if (req.url === "/api/v1/diff" && req.method === "POST") {
    res.writeHead(202, { "content-type": "application/json", "retry-after": "0.1" });
    res.end(JSON.stringify({ job_id: "job_diff_1", status: "queued" }));
    return;
  }
  if (req.url === "/api/v1/diff?job_id=job_diff_1" && req.method === "GET") {
    diffPolls++;
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ changes: [{ field: "fee", old: "$75", new: "$95" }] }));
    return;
  }
  if (req.url === "/api/v1/redact/audit") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ leaked_count: 1, findings: [{ page: 1, text: "hidden" }] }));
    return;
  }
  if (req.url.startsWith("/api/v1/redact")) {
    res.writeHead(200, {
      "content-type": "application/pdf",
      "x-redaction-total": "2",
      "x-redaction-residual-hits": "0",
      "x-redaction-metadata-clean": "true",
      "x-redaction-receipt-sha256": "abc123",
      ...qHeaders,
    });
    res.end(Buffer.from("%PDF-1.4\n%redacted"));
    return;
  }
  if (req.url === "/api/v1/split") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ documents: [{ document_type: "invoice", pages: [1, 2] }] }));
    return;
  }
  if (req.url === "/api/v1/fill/inspect") {
    res.writeHead(200, { "content-type": "application/json", ...qHeaders });
    res.end(JSON.stringify({ format: "hwpx", fields: [{ label: "Company", type: "cell" }] }));
    return;
  }
  if (req.url.startsWith("/api/v1/fill")) {
    res.writeHead(200, {
      "content-type": "application/hwp+zip",
      "x-fill-report": JSON.stringify({ filled: 1, round_trip_ok: true }),
      ...qHeaders,
    });
    res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]));
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

await new Promise((r) => mock.listen(0, "127.0.0.1", r));
const { port } = mock.address();

const proc = spawn(process.execPath, ["server.js"], {
  cwd: path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  env: {
    ...process.env,
    JUNTAK_API_BASE: `http://127.0.0.1:${port}`,
    JUNTAK_API_KEY: "jtk_live_00000000000000000000000000000000",
  },
  stdio: ["pipe", "pipe", "inherit"],
});

const rl = readline.createInterface({ input: proc.stdout });
const pending = new Map();
rl.on("line", (line) => {
  const msg = JSON.parse(line);
  const fn = pending.get(msg.id);
  if (fn) {
    pending.delete(msg.id);
    fn(msg);
  }
});

let seq = 1;
function rpc(method, params = {}) {
  const id = seq++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

try {
  const init = await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.2.1" } });
  assert.equal(init.result.serverInfo.name, "juntak-mcp-server");
  assert.equal(init.result.serverInfo.version, "1.2.1");

  const list = await rpc("tools/list");
  assert.equal(list.result.tools.length, 12);

  const presets = await rpc("tools/call", { name: "juntak_list_extract_presets", arguments: {} });
  assert.equal(presets.result.isError, false);
  assert.equal(JSON.parse(presets.result.content[0].text).presets.length, 3);

  const usage = await rpc("tools/call", { name: "juntak_get_usage", arguments: {} });
  assert.equal(usage.result.isError, false);
  assert.equal(JSON.parse(usage.result.content[0].text).remaining, 999);

  const parsed = await rpc("tools/call", { name: "juntak_parse_document", arguments: { file_path: samplePdf } });
  assert.equal(parsed.result.isError, false);
  assert.equal(JSON.parse(parsed.result.content[0].text).table_count, 1);

  // A look that fails is repeated without a second upload. A refusal is told in its own words.
  const parse = (name, words) => {
    fs.writeFileSync(path.join(tmpDir, name), "%PDF-1.4\n" + words);
    return rpc("tools/call", { name: "juntak_parse_document", arguments: { file_path: path.join(tmpDir, name) } });
  };
  const sent = uploads;
  const shaky = await parse("shaky.pdf", "%shaky");
  assert.equal(shaky.result.isError, false);
  assert.equal(JSON.parse(shaky.result.content[0].text).table_count, 1);
  assert.equal(uploads, sent + 1);
  const damaged = await parse("damaged.pdf", "%damaged");
  assert.equal(damaged.result.isError, true);
  assert.match(damaged.result.content[0].text, /This file is damaged/);
  const quota = await parse("quota.pdf", "%quota");
  assert.equal(quota.result.isError, true);
  assert.match(quota.result.content[0].text, /Monthly quota of 1000 requests reached/);

  const xlsxOut = path.join(tmpDir, "out.xlsx");
  const excel = await rpc("tools/call", { name: "juntak_extract_tables_excel", arguments: { file_path: samplePdf, output_path: xlsxOut } });
  assert.equal(excel.result.isError, false);
  assert.deepEqual([...fs.readFileSync(xlsxOut).subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);

  const extracted = await rpc("tools/call", { name: "juntak_extract_structured", arguments: { file_path: samplePdf, preset: "invoice" } });
  assert.equal(extracted.result.isError, false);
  assert.equal(JSON.parse(extracted.result.content[0].text).fields.total.value, "100.00");

  const verified = await rpc("tools/call", { name: "juntak_verify_document", arguments: { file_path: samplePdf } });
  assert.equal(verified.result.isError, false);
  assert.equal(JSON.parse(verified.result.content[0].text).risk_level, "low");

  const diffed = await rpc("tools/call", { name: "juntak_compare_documents", arguments: { old_file_path: samplePdf, new_file_path: samplePdf2 } });
  assert.equal(diffed.result.isError, false);
  assert.equal(diffPolls, 1);
  assert.equal(JSON.parse(diffed.result.content[0].text).changes[0].new, "$95");

  const audited = await rpc("tools/call", { name: "juntak_audit_redaction", arguments: { file_path: samplePdf } });
  assert.equal(audited.result.isError, false);
  assert.equal(JSON.parse(audited.result.content[0].text).leaked_count, 1);

  const redOut = path.join(tmpDir, "redacted.pdf");
  const redacted = await rpc("tools/call", { name: "juntak_redact_pii", arguments: { file_path: samplePdf, output_path: redOut } });
  assert.equal(redacted.result.isError, false);
  assert.ok(fs.existsSync(redOut));

  const split = await rpc("tools/call", { name: "juntak_split_binder", arguments: { file_path: samplePdf, categories: ["invoice", "receipt"] } });
  assert.equal(split.result.isError, false);
  assert.equal(JSON.parse(split.result.content[0].text).documents[0].document_type, "invoice");

  const inspected = await rpc("tools/call", { name: "juntak_inspect_form", arguments: { file_path: sampleHwpx } });
  assert.equal(inspected.result.isError, false);
  assert.equal(JSON.parse(inspected.result.content[0].text).format, "hwpx");

  const filledOut = path.join(tmpDir, "filled.hwpx");
  const filled = await rpc("tools/call", {
    name: "juntak_fill_form",
    arguments: { file_path: sampleHwpx, values: { Company: "Juntak Labs" }, output_path: filledOut },
  });
  assert.equal(filled.result.isError, false);
  assert.ok(fs.existsSync(filledOut));
  assert.equal(JSON.parse(filled.result.content[0].text).fill_report.round_trip_ok, true);

  console.log("MCP_SERVER_V121_TEST_PASS: all 12 tools + async diff 202 polling + binary xlsx/pdf/hwpx writes verified!");
} finally {
  proc.kill();
  mock.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
