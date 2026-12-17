// End-to-end stdio JSON-RPC test for juntak-mcp-server against a local mock API server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "juntak-mcp-test-"));
const samplePdf = path.join(tmpDir, "invoice.pdf");
fs.writeFileSync(samplePdf, "%PDF-1.4\n%sample");

const mock = http.createServer(async (req, res) => {
  assert.equal(req.headers["x-api-key"], "jtk_live_00000000000000000000000000000000");
  for await (const _ of req) {}
  if (req.url === "/api/v1/usage") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ prefix: "jtk_live_000000", plan: "free", monthly_limit: 200, used: 1, remaining: 199 }));
    return;
  }
  if (req.url.startsWith("/api/v1/tables")) {
    res.writeHead(200, {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "x-juntak-limit": "200",
      "x-juntak-used": "2",
      "x-juntak-remaining": "198",
    });
    res.end(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]));
    return;
  }
  if (req.url === "/api/v1/parse") {
    res.writeHead(200, { "content-type": "application/json", "x-juntak-limit": "200", "x-juntak-used": "1", "x-juntak-remaining": "199" });
    res.end(JSON.stringify({ filename: "invoice.pdf", page_count: 1, markdown: "| Total | 100 |", pages: [{ page: 1, tables: [{}] }] }));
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
  const init = await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } });
  assert.equal(init.result.serverInfo.name, "juntak-mcp-server");

  const list = await rpc("tools/list");
  assert.equal(list.result.tools.length, 6);

  const usage = await rpc("tools/call", { name: "juntak_get_usage", arguments: {} });
  assert.equal(usage.result.isError, false);
  assert.equal(JSON.parse(usage.result.content[0].text).remaining, 199);

  const parsed = await rpc("tools/call", { name: "juntak_parse_document", arguments: { file_path: samplePdf } });
  assert.equal(parsed.result.isError, false);
  assert.equal(JSON.parse(parsed.result.content[0].text).table_count, 1);

  const xlsxOut = path.join(tmpDir, "out.xlsx");
  const excel = await rpc("tools/call", {
    name: "juntak_extract_tables_excel",
    arguments: { file_path: samplePdf, output_path: xlsxOut },
  });
  assert.equal(excel.result.isError, false);
  assert.ok(fs.existsSync(xlsxOut));
  assert.deepEqual([...fs.readFileSync(xlsxOut).subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);

  console.log("MCP_SERVER_TEST_PASS: initialize, tools/list (6 tools), usage, parse, tables-to-xlsx verified!");
} finally {
  proc.kill();
  mock.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
