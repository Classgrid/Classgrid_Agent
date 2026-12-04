// The real size of an account picture is asked of storage when its link is saved (services/account-picture.service.js):
// over 5 MB it is refused and removed; anything that cannot be asked, or a storage that does not answer, goes through.
//   node --experimental-test-module-mocks --test tests/account-picture.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const BASE = "https://files.example";
// (storage itself is not reached: the rule gets its two calls passed in; only the link's key comes from r2Client)
mock.module("../src/config/r2Client.js", {
    namedExports: {
        r2KeyOfUrl: (url) => (typeof url === "string" && url.startsWith(`${BASE}/`) ? decodeURIComponent(url.slice(BASE.length + 1)) : null),
        r2ObjectSize: async () => { throw new Error("storage must not be asked in this test"); },
        deleteFromR2: async () => { throw new Error("storage must not be changed in this test"); },
    },
});
const { accountPictureAllowed, accountPictureTooBig, ACCOUNT_PICTURE_MAX_BYTES, ACCOUNT_PICTURE_TOO_BIG } = await import("../src/services/account-picture.service.js");

const ME = "64b000000000000000000001";
const OTHER = "64b000000000000000000002";
const MB = 1024 * 1024;
const storage = (sizes) => {
    const removed = [];
    const asked = [];
    return {
        asked, removed,
        ask: async (key) => { asked.push(key); if (!(key in sizes)) throw new Error("no such object"); return sizes[key]; },
        remove: async (key) => { removed.push(key); },
    };
};

test("5 MB is the most; exactly 5 MB is allowed, one byte more is not, and an unknown size is never too big", () => {
    assert.equal(ACCOUNT_PICTURE_MAX_BYTES, 5 * MB);
    assert.equal(accountPictureTooBig(5 * MB), false);
    assert.equal(accountPictureTooBig(5 * MB + 1), true);
    assert.equal(accountPictureTooBig(NaN), false);
    assert.equal(accountPictureTooBig(undefined), false);
});

test("a picture of the person's own folder under the limit is allowed and stays in storage", async () => {
    const s = storage({ [`${ME}/1-avatar.jpg`]: 300 * 1024 });
    assert.deepEqual(await accountPictureAllowed(`${BASE}/${ME}/1-avatar.jpg`, ME, s), { ok: true });
    assert.deepEqual(s.asked, [`${ME}/1-avatar.jpg`]);
    assert.deepEqual(s.removed, []);
});

test("a picture that really is over 5 MB is refused with the screens' own sentence and removed from storage", async () => {
    const s = storage({ [`${ME}/2-banner.png`]: 40 * MB });
    assert.deepEqual(await accountPictureAllowed(`${BASE}/${ME}/2-banner.png`, ME, s), { ok: false, status: 413, message: ACCOUNT_PICTURE_TOO_BIG });
    assert.deepEqual(s.removed, [`${ME}/2-banner.png`]);
});

test("what cannot be asked is left to the caller's own rule: no picture, a picture kept in the profile, another site, another person's folder", async () => {
    const s = storage({ [`${OTHER}/3-avatar.jpg`]: 40 * MB });
    for (const link of [undefined, null, "", "data:image/png;base64,AAAA", "https://elsewhere.example/a.png", `${BASE}/${OTHER}/3-avatar.jpg`, 42]) {
        assert.deepEqual(await accountPictureAllowed(link, ME, s), { ok: true });
    }
    assert.deepEqual(s.asked, [], "storage is asked only about the person's own folder");
    assert.deepEqual(s.removed, [], "and nothing of anyone else's is ever removed");
});

test("storage does not answer, or has no such picture yet: the picture goes through, as before", async () => {
    const s = storage({});
    assert.deepEqual(await accountPictureAllowed(`${BASE}/${ME}/4-avatar.jpg`, ME, s), { ok: true });
    assert.deepEqual(s.removed, []);
});

test("a picture over the limit that cannot be removed is still refused", async () => {
    const s = storage({ [`${ME}/5-logo.png`]: 6 * MB });
    s.remove = async () => { throw new Error("storage is busy"); };
    assert.equal((await accountPictureAllowed(`${BASE}/${ME}/5-logo.png`, ME, s)).ok, false);
});

test("no account id: nothing is asked", async () => {
    const s = storage({ [`${ME}/6-avatar.jpg`]: 40 * MB });
    assert.deepEqual(await accountPictureAllowed(`${BASE}/${ME}/6-avatar.jpg`, null, s), { ok: true });
    assert.deepEqual(s.asked, []);
});
