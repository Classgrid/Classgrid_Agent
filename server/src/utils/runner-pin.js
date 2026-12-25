// Which of the person's Classgrid apps a step on their computer belongs to (owner, 2026-12-25: with the desktop app,
// its test copy and the editor extension open on one account, a chat's steps went to whichever app answered first:
// "check job job22-tox5 ... Error: no background command", "why is none of its commands run in the background").
// Every app gives itself an id when it starts (desktop/runner.js APP_ID) and says it two ways: in its connection's
// login (auth.appId) and on every reply to a step (reply.appId). A step that started a background command names it
// on its reply too (reply.startedJobId). The server keeps, per chat, the app the chat is open in, and per background
// command, the app that started it (services/local-runner.service.js). An app from before this says no id:
// everything then goes as it did before.

const APP_ID = /^[a-f0-9]{12,64}$/;
const JOB_ID = /^job\d+-[a-z0-9]{1,12}$/;

/** The app's id on a reply (or on any { appId }), or null */
export const appOf = (reply) => (typeof reply?.appId === "string" && APP_ID.test(reply.appId) ? reply.appId : null);

/** The app behind a runner connection: learnt from one of its replies (data.appId), else as it said when connecting */
export const socketApp = (s) => appOf({ appId: s?.data?.appId }) || appOf({ appId: s?.handshake?.auth?.appId });

/** A background command's id as the app makes them (job22-tox5), or null */
export const jobIdOf = (id) => (typeof id === "string" && JOB_ID.test(id) ? id : null);

// Only the app's own field counts (reply.startedJobId, set where the app makes the job). The reply's text is never
// read for it: a command can print "job_id: job1-abcd" itself, and a long message after the app's sentence can push
// the real id out of reach.
const STARTS_JOBS = new Set(["start_background_command", "execute_terminal_command", "run_code"]);

/** The id of the background command this step's reply says it started, or null */
export const jobStartedIn = (tool, reply) => (STARTS_JOBS.has(String(tool)) ? jobIdOf(reply?.startedJobId) : null);

/** The connections in the order they are asked: the wanted app's own first, the others after it in their old order */
export const pinnedFirst = (sockets, app) =>
    (app ? [...sockets.filter((s) => socketApp(s) === app), ...sockets.filter((s) => socketApp(s) !== app)] : sockets);

/**
 * True when another chat's answer may run this chat's step on its app: no app is known for the step (as before), or
 * that answer's app is the very app the step belongs to.
 */
export const mayBorrow = (execApp, wantedApp) => !wantedApp || execApp === wantedApp;
