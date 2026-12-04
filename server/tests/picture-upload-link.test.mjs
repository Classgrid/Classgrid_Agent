// POST /api/user/upload-url gives a storage link for the small cropped pictures of an account: the profile picture
// and banner, the platform logo and a project's logo. It gave a link for any file of any type with no check (owner,
// 2026-12-04: a way to store files outside the plan's upload limits). Checked here:
//   - pictureLinkProblem: a JPEG or a PNG is fine, with a stated size up to 5 MB or with none (the apps in use today
//     state none); any other type, a size over 5 MB, a size that is no size, and a missing name or type are refused,
//     each with its own status and words
//   - the route itself: what every screen that uses it sends today still gets its link, under the account's own
//     folder and made for exactly the type sent; a refused request never reaches storage
// Storage, the accounts and the sign-in are stand-ins: no link is really made.
// Run: node --experimental-test-module-mocks --test tests/picture-upload-link.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const USER = { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", email: "a@example.com", role: "user" };
const pass = (req, res, next) => next();
const nothing = async () => {};
// (every link storage is asked for: the file's place and its type)
const made = [];
mock.module("../src/services/r2.service.js", {
    namedExports: { generateR2UploadUrl: async (fileName, fileType) => { made.push({ fileName, fileType }); return { uploadUrl: `https://storage.example/put/${fileName}`, publicUrl: `https://files.example/${fileName}` }; } },
});
// (storage is not reached: the real size of a saved picture has its own test, account-picture.test.mjs)
mock.module("../src/config/r2Client.js", { namedExports: { r2KeyOfUrl: () => null, r2ObjectSize: async () => 0, deleteFromR2: async () => {} } });
mock.module("../src/config/awsS3Client.js", { namedExports: { getAwsS3PresignedUploadUrl: async () => ({ uploadUrl: "", publicUrl: "" }) } });
mock.module("../src/models/User.js", { defaultExport: {} });
mock.module("../src/models/Organization.js", { defaultExport: {} });
mock.module("../config/db.js", { defaultExport: nothing });
mock.module("../src/middleware/auth.middleware.js", { namedExports: { isAuthenticated: (req, res, next) => { req.user = USER; next(); } } });
mock.module("../src/controllers/account-emails.controller.js", { namedExports: { listAccountEmails: nothing, addAccountEmail: nothing, confirmAccountEmail: nothing, removeAccountEmail: nothing } });
mock.module("../src/middleware/institution-profile.middleware.js", { namedExports: { attachInstitutionProfile: () => pass } });
mock.module("../src/config/supabaseClient.js", { namedExports: { getChatSb: () => null } });
mock.module("../src/config/redis.js", { defaultExport: { get: async () => null, set: async () => "OK", del: async () => 1 } });
mock.module("../src/services/ai-feature-limits.js", { namedExports: { normalizeWhatsappNumber: (n) => String(n || "") } });

const { default: router, pictureLinkProblem, PICTURE_LINK_TYPES, PICTURE_LINK_MAX_BYTES } = await import("../src/routes/user.routes.js");

const MB = 1024 * 1024;

// The route's own handlers, with a signed-in account
async function ask(body) {
    const layer = router.stack.find((l) => l.route?.path === "/upload-url" && l.route.methods.post);
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    const handlers = layer.route.stack.map((s) => s.handle);
    const req = { body };
    const run = async (i) => { if (i < handlers.length) await handlers[i](req, res, () => run(i + 1)); };
    await run(0);
    return res;
}

test("the limit is the one every screen that uses the link already has: JPEG or PNG, 5 MB", () => {
    assert.deepEqual(PICTURE_LINK_TYPES, ["image/jpeg", "image/png"]);
    assert.equal(PICTURE_LINK_MAX_BYTES, 5 * MB);
});

test("a JPEG or a PNG is fine, with its size or with none", () => {
    assert.equal(pictureLinkProblem({ fileName: "avatar-1.jpg", fileType: "image/jpeg" }), null);
    assert.equal(pictureLinkProblem({ fileName: "project-logo-1.png", fileType: "image/png" }), null);
    assert.equal(pictureLinkProblem({ fileName: "banner-1.jpg", fileType: "image/jpeg", fileSize: 300 * 1024 }), null);
    assert.equal(pictureLinkProblem({ fileName: "banner-1.jpg", fileType: "image/jpeg", fileSize: 5 * MB }), null);
    assert.equal(pictureLinkProblem({ fileName: "banner-1.jpg", fileType: "image/jpeg", fileSize: "204800" }), null);
    // (no size said: null and "" are the same as leaving it out)
    assert.equal(pictureLinkProblem({ fileName: "a.png", fileType: "image/png", fileSize: null }), null);
    assert.equal(pictureLinkProblem({ fileName: "a.png", fileType: "image/png", fileSize: "" }), null);
});

test("anything that is not a JPEG or a PNG is refused", () => {
    const types = ["application/pdf", "video/mp4", "application/zip", "text/html", "image/svg+xml", "image/gif", "image/webp", "application/octet-stream", "image/jpeg; charset=x", "IMAGE/PNG", " image/png", "image/*"];
    for (const fileType of types) {
        assert.deepEqual(pictureLinkProblem({ fileName: "x.bin", fileType }), { status: 400, message: "Only a JPEG or PNG picture can be uploaded here." }, fileType);
    }
    // (a picture's name on another type of file changes nothing)
    assert.equal(pictureLinkProblem({ fileName: "avatar.jpg", fileType: "video/mp4" }).status, 400);
});

test("a picture over 5 MB is refused, and a size that is no size", () => {
    assert.deepEqual(pictureLinkProblem({ fileName: "a.jpg", fileType: "image/jpeg", fileSize: 5 * MB + 1 }), { status: 413, message: "The picture is bigger than 5 MB. Pick a smaller one." });
    assert.equal(pictureLinkProblem({ fileName: "a.jpg", fileType: "image/jpeg", fileSize: "900000000" }).status, 413);
    for (const fileSize of [0, -1, "big", Number.NaN, Infinity, {}, []]) {
        assert.deepEqual(pictureLinkProblem({ fileName: "a.jpg", fileType: "image/jpeg", fileSize }), { status: 400, message: "The picture's size is not right." }, String(fileSize));
    }
});

test("a missing name or type is refused with the words the route always had", () => {
    const refused = { status: 400, message: "Filename and file type are required" };
    assert.deepEqual(pictureLinkProblem({ fileType: "image/png" }), refused);
    assert.deepEqual(pictureLinkProblem({ fileName: "a.png" }), refused);
    assert.deepEqual(pictureLinkProblem({}), refused);
    assert.deepEqual(pictureLinkProblem(), refused);
    // (a name or a type that is not text was an error inside the route before)
    assert.deepEqual(pictureLinkProblem({ fileName: { a: 1 }, fileType: "image/png" }), refused);
    assert.deepEqual(pictureLinkProblem({ fileName: "a.png", fileType: ["image/png"] }), refused);
});

test("the route: what the website and the phone app send today still gets its link, in the account's own folder", async () => {
    made.length = 0;
    const sentToday = [
        { fileName: "avatar-1764800000000.jpg", fileType: "image/jpeg" }, // profile picture (website crop tool, phone app)
        { fileName: "banner-1764800000000.png", fileType: "image/png" }, // profile banner
        { fileName: "platform-logo-1764800000000.png", fileType: "image/png" }, // Settings > platform logo
        { fileName: "project-logo-1764800000000.jpg", fileType: "image/jpeg" }, // a project's logo (Studio, Project Mode, Mastero, phone app)
    ];
    for (const body of sentToday) {
        const res = await ask(body);
        assert.equal(res.code, 200, body.fileName);
        assert.match(res.body.uploadUrl, /^https:\/\/storage\.example\/put\//);
        assert.match(res.body.publicUrl, new RegExp(`^https://files\\.example/${USER._id}/\\d+-${body.fileName.replace(".", "\\.")}$`));
    }
    assert.deepEqual(made.map((m) => m.fileType), ["image/jpeg", "image/png", "image/png", "image/jpeg"]);
    assert.ok(made.every((m) => m.fileName.startsWith(`${USER._id}/`)));
});

test("the route: a refused request gets its status and words, and storage is never asked for a link", async () => {
    made.length = 0;
    const video = await ask({ fileName: "film.mp4", fileType: "video/mp4" });
    assert.deepEqual([video.code, video.body], [400, { message: "Only a JPEG or PNG picture can be uploaded here." }]);
    const big = await ask({ fileName: "avatar.jpg", fileType: "image/jpeg", fileSize: 40 * MB });
    assert.deepEqual([big.code, big.body], [413, { message: "The picture is bigger than 5 MB. Pick a smaller one." }]);
    const empty = await ask({});
    assert.deepEqual([empty.code, empty.body], [400, { message: "Filename and file type are required" }]);
    assert.equal((await ask(undefined)).code, 400);
    assert.equal(made.length, 0);
    // (a stated size inside the limit goes through)
    assert.equal((await ask({ fileName: "avatar.jpg", fileType: "image/jpeg", fileSize: 2 * MB })).code, 200);
    assert.equal(made.length, 1);
});
