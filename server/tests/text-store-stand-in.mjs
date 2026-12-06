// A text store in memory for tests, in place of services/text-store.service.js: the same functions with the same
// answers, and nothing leaves the test (the real one writes to file storage, R2).
//   const store = textStoreStandIn();
//   mock.module("../src/services/text-store.service.js", { namedExports: store.namedExports });
//   store.kept            Map of key -> text, as storage has it now
//   store.failing = "put" | "get" | null   makes the next calls of that kind fail, like storage not answering
import crypto from "crypto";

const FOLDERS = { page: ["page-html", "html"], video: ["video-source", "html"], doc: ["doc-text", "md"] };
const KEY_RE = /^(page-html|video-source|doc-text)\/[a-f0-9]{24}\/[a-z0-9]+-[a-f0-9]{32}\.(html|md)$/;

export function textStoreStandIn() {
    const store = { kept: new Map(), failing: null, puts: 0, gets: 0 };
    const isTextKey = (key) => typeof key === "string" && KEY_RE.test(key);
    store.namedExports = {
        textBytes: (text) => Buffer.byteLength(String(text ?? ""), "utf8"),
        isTextKey,
        putText: async (kind, id, text) => {
            if (store.failing === "put") throw new Error("storage does not answer");
            const [folder, ext] = FOLDERS[kind];
            const key = `${folder}/${String(id).toLowerCase()}/${Date.now().toString(36)}-${crypto.randomBytes(16).toString("hex")}.${ext}`;
            store.kept.set(key, String(text ?? ""));
            store.puts += 1;
            return { key, bytes: Buffer.byteLength(String(text ?? ""), "utf8") };
        },
        getText: async (key) => {
            if (store.failing === "get") throw new Error("storage does not answer");
            if (!isTextKey(key)) throw new Error("getText: this is not the key of a stored text");
            if (!store.kept.has(key)) throw new Error("NoSuchKey");
            store.gets += 1;
            return store.kept.get(key);
        },
        dropText: async (...keys) => {
            let n = 0;
            for (const key of [...new Set(keys.flat().filter(isTextKey))]) if (store.kept.delete(key)) n += 1;
            return n;
        },
    };
    return store;
}
