// Who is online in Grids (client/src/features/chat/lib/onlinePresence.ts; owner, 2026-12-19: "two people are online
// and the green is missing"). The page's side of the presence channel: it must list the person and keep them listed
// through a slow network, a join that never finishes, a dropped connection and a PC that slept, with no reload.
// The file is plain TypeScript with nothing from the app in it, so Node reads it as it is; the channel is a stand-in.
// Run: node --test tests/online-presence.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const { createOnlinePresence, PRESENCE_TOPIC } = await import("../../client/src/features/chat/lib/onlinePresence.ts");

// A stand-in for the Supabase client: channels that join when the test says so
function fakeClient() {
    const client = {
        made: [], open: [], removed: [], connects: 0, socket: "open",
        realtime: {
            isConnected: () => client.socket === "open",
            isConnecting: () => client.socket === "opening",
            isDisconnecting: () => false,
            connect: () => { client.connects += 1; client.socket = "opening"; },
        },
        getChannels: () => client.open,
        channel(topic, opts) {
            const ch = {
                topic, key: opts.config.presence.key, state: "closed", list: {}, tracks: 0, answers: [],
                on(_type, _filter, fn) { ch.sync = fn; return ch; },
                subscribe(fn) { ch.state = "joining"; ch.status = fn; return ch; },
                presenceState: () => ch.list,
                async track() {
                    ch.tracks += 1;
                    const answer = ch.answers.shift() || "ok";
                    if (answer === "ok") { ch.list = { ...ch.list, [ch.key]: [{}] }; ch.sync(); }
                    return answer;
                },
                // (the test's own: the server let the channel in, with these people already there)
                join(others = []) {
                    ch.state = "joined";
                    ch.list = Object.fromEntries(others.map((id) => [id, [{}]]));
                    ch.status("SUBSCRIBED");
                    ch.sync();
                },
            };
            client.made.push(ch);
            client.open.push(ch);
            return ch;
        },
        async removeChannel(ch) {
            ch.state = "closed";
            client.open = client.open.filter((c) => c !== ch);
            client.removed.push(ch);
            return "ok";
        },
    };
    return client;
}

const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done)); };
async function pass(t, ms) {
    // (in steps, so that what a timer starts has run before the next timer is due)
    for (let left = ms; left > 0; left -= 500) { t.mock.timers.tick(Math.min(500, left)); await settle(); }
}
function setup(t) {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_800_000_000_000 });
    const client = fakeClient();
    const presence = createOnlinePresence(() => client, null, null);
    t.after(() => presence.stop());
    return { client, presence, last: () => client.made[client.made.length - 1] };
}

test("a signed-in person joins the one channel under their own id and is listed once it lets them in", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    assert.equal(client.made.length, 1);
    assert.equal(last().topic, PRESENCE_TOPIC);
    assert.equal(last().key, "u1");
    assert.equal(last().tracks, 0, "nothing is said before the channel has let the person in");
    last().join(["u2"]);
    await settle();
    assert.equal(last().tracks, 1);
    assert.deepEqual([...presence.getOnline()].sort(), ["u1", "u2"]);
    presence.start("u1");
    assert.equal(client.made.length, 1, "the same person again starts nothing new");
});

test("the 'I am here' message that fails or times out is sent again until the channel says ok", async (t) => {
    const { presence, last } = setup(t);
    presence.start("u1");
    last().answers = ["timed out", "error"];
    last().join();
    await settle();
    assert.equal(last().tracks, 1);
    assert.equal(presence.getOnline().has("u1"), false);
    await pass(t, 2000);
    assert.equal(last().tracks, 2);
    await pass(t, 4000);
    assert.equal(last().tracks, 3);
    assert.equal(presence.getOnline().has("u1"), true);
    await pass(t, 120000);
    assert.equal(last().tracks, 3, "and no more once it is listed");
});

test("joined but missing from the list: seen at the next check and listed again", async (t) => {
    const { presence, last } = setup(t);
    presence.start("u1");
    last().join();
    await settle();
    last().list = {};
    await pass(t, 15000);
    assert.equal(last().tracks, 2);
    assert.equal(Object.keys(last().list).includes("u1"), true);
});

test("a join that never finishes is thrown away and made afresh", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    const first = last();
    await pass(t, 30000);
    assert.equal(client.made.length, 1, "the library's own retries get their time first");
    await pass(t, 20000);
    assert.equal(client.removed.includes(first), true);
    assert.equal(client.made.length, 2);
    assert.equal(last().key, "u1");
    last().join();
    await settle();
    assert.equal(presence.getOnline().has("u1"), true);
    await pass(t, 120000);
    assert.equal(client.made.length, 2, "a joined channel is left alone");
});

test("a channel that went down and stays down is made afresh; a short drop is left to the library", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    const first = last();
    first.join();
    await settle();
    first.state = "errored";
    first.status("CHANNEL_ERROR");
    await pass(t, 20000);
    first.state = "joined";
    first.status("SUBSCRIBED");
    await pass(t, 60000);
    assert.equal(client.made.length, 1, "back within the library's retries: nothing is thrown away");
    first.state = "errored";
    first.status("TIMED_OUT");
    await pass(t, 60000);
    assert.equal(client.removed.includes(first), true);
    assert.equal(client.made.length >= 2, true);
});

test("a channel waiting to join with no socket open has one opened", async (t) => {
    const { client, presence } = setup(t);
    client.socket = "closed";
    presence.start("u1");
    await pass(t, 15000);
    assert.equal(client.connects, 1);
});

test("after the PC slept the old connection is not trusted: a fresh one is made", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    const first = last();
    first.join(["u2"]);
    await settle();
    const left = [];
    presence.onLeft((ids, exact) => left.push({ ids: [...ids].sort(), exact }));
    t.mock.timers.setTime(Date.now() + 10 * 60 * 1000);
    presence.check();
    await settle();
    assert.equal(client.removed.includes(first), true);
    assert.equal(presence.getOnline().size, 0, "nobody is known to be online while not connected");
    assert.deepEqual(left, [{ ids: ["u1", "u2"], exact: false }], "and nobody is said to have left just now");
    await pass(t, 1000);
    assert.equal(client.made.length, 2);
    last().join(["u2"]);
    await settle();
    assert.deepEqual([...presence.getOnline()].sort(), ["u1", "u2"]);
});

test("a person seen leaving is told as it happens; the first list after a join tells nobody's time", async (t) => {
    const { presence, last } = setup(t);
    const left = [];
    presence.onLeft((ids, exact) => left.push({ ids, exact }));
    presence.start("u1");
    last().join(["u2", "u3"]);
    await settle();
    last().list = { u1: [{}], u3: [{}] };
    last().sync();
    assert.deepEqual(left, [{ ids: ["u2"], exact: true }]);
});

test("another account on the same page: the old one leaves, the new one joins under its own id", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    const first = last();
    first.join();
    await settle();
    presence.start("u9");
    await pass(t, 1000);
    assert.equal(client.removed.includes(first), true);
    assert.equal(last().key, "u9");
});

test("signing out leaves the channel, empties the list and stops checking", async (t) => {
    const { client, presence, last } = setup(t);
    presence.start("u1");
    const first = last();
    first.join(["u2"]);
    await settle();
    presence.stop();
    await settle();
    assert.equal(client.removed.includes(first), true);
    assert.equal(presence.getOnline().size, 0);
    await pass(t, 120000);
    assert.equal(client.made.length, 1);
});

test("no chat key in the build (no client): nothing is joined and nothing breaks", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_800_000_000_000 });
    const presence = createOnlinePresence(() => null, null, null);
    presence.start("u1");
    await pass(t, 60000);
    assert.equal(presence.getOnline().size, 0);
    presence.stop();
});
