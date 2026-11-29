// A request one copy of the server passes on to the other (services/sibling-process.js forwardToSibling) must be
// readable there. Owner, 2026-11-29: every message of a chat with helpers came back "Unable to answer right now".
// The app sends its chat request gzipped; the rescue copy read it, then passed it on to the main copy (the chat's
// helpers were there) as plain JSON but still with the header "Content-Encoding: gzip". The main copy tried to unzip
// plain JSON, failed with "incorrect header check" and refused the message with 400.
// Checked here, against a real second server that reads a body the way the real one does (unzips what says gzip):
//   - a gzipped request is passed on as plain JSON, without the gzip header, and is read there
//   - the other headers (the sign-in cookie, the content type) still go with it, and the reply comes back as it is
//   - a request with no body (GET) is passed on as it is
//   - a request that already came from the other copy is never passed back
// Run: node --test tests/sibling-forward.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import { once, EventEmitter } from "node:events";

// The other copy: reads the body like express.json (gunzips a body whose header says gzip, 400 when that fails)
const seen = [];
const other = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
        let raw = Buffer.concat(chunks);
        try {
            if (/gzip/i.test(String(req.headers["content-encoding"] || ""))) raw = zlib.gunzipSync(raw);
        } catch (e) {
            res.writeHead(400, { "content-type": "application/json" });
            return res.end(JSON.stringify({ message: e.message }));
        }
        seen.push({ method: req.method, url: req.url, headers: req.headers, body: raw.length ? JSON.parse(raw.toString("utf8")) : null });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
    });
});
other.listen(0, "127.0.0.1");
await once(other, "listening");
// (this process plays the rescue copy; the server above is the main one)
process.env.CG_PROCESS_ROLE = "rescue";
process.env.CG_MAIN_PORT = String(other.address().port);
const { forwardToSibling } = await import("../src/services/sibling-process.js");
test.after(() => other.close());

// The app's reply, as the first copy relays it
function reply() {
    const res = new EventEmitter();
    res.status = 0; res.headers = null; res.chunks = [];
    res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
    res.write = (c) => { res.chunks.push(Buffer.from(c)); return true; };
    res.end = (c) => { if (c) res.chunks.push(Buffer.from(c)); res.emit("finish"); };
    res.text = () => Buffer.concat(res.chunks).toString("utf8");
    res.finished = once(res, "finish"); // (waited for from the start: a short reply is relayed whole before the call returns)
    return res;
}
const ask = { question: "hello", sessionId: "9245ef4f-1afc-404c-b0d6-84338f8806d0", pcTools: true };

test("a gzipped chat request is passed on readable: plain JSON without the gzip header", async () => {
    seen.length = 0;
    // (as it stands in the first copy after its own body parser: the body unzipped and parsed, the headers as sent)
    const req = { method: "POST", originalUrl: "/api/ai/ask", headers: { "content-type": "application/json", "content-encoding": "gzip", "content-length": "412", cookie: "token=abc", host: "api.classgrid.in" }, body: ask };
    const res = reply();
    const sent = await forwardToSibling(req, res);
    await res.finished;
    assert.equal(sent, true);
    assert.equal(res.status, 200, res.text());
    assert.deepEqual(JSON.parse(res.text()), { ok: true });
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0].body, ask);
    assert.equal(seen[0].url, "/api/ai/ask");
    assert.equal(seen[0].headers["content-encoding"], undefined);
    assert.equal(seen[0].headers["content-type"], "application/json");
    assert.equal(seen[0].headers.cookie, "token=abc");
    assert.equal(seen[0].headers["x-cg-sibling"], "rescue");
});

test("a request that was not gzipped is passed on as before", async () => {
    seen.length = 0;
    const res = reply();
    assert.equal(await forwardToSibling({ method: "POST", originalUrl: "/api/ai/turn/abc/cmd", headers: { "content-type": "application/json" }, body: { type: "say", text: "hi" } }, res), true);
    await res.finished;
    assert.equal(res.status, 200);
    assert.deepEqual(seen[0].body, { type: "say", text: "hi" });
});

test("a request with no body is passed on as it is", async () => {
    seen.length = 0;
    const res = reply();
    assert.equal(await forwardToSibling({ method: "GET", originalUrl: "/api/ai/turn/abc/events", headers: { cookie: "token=abc" } }, res), true);
    await res.finished;
    assert.equal(seen[0].method, "GET");
    assert.equal(seen[0].body, null);
});

test("a request that already came from the other copy is never passed back", async () => {
    seen.length = 0;
    assert.equal(await forwardToSibling({ method: "POST", originalUrl: "/api/ai/ask", headers: { "x-cg-sibling": "main", "content-encoding": "gzip" }, body: ask }, reply()), false);
    assert.equal(seen.length, 0);
});
