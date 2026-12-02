// A message that names no project, in a chat that already belongs to one.
//
// The desktop app sends the project that is open on its screen with every message (body.projectId), and the server
// links the chat to it and to the place the message came from: the copy on that computer when the project is "On this
// computer" there, the cloud copy otherwise (ide-project.service.js linkChatToProject). A message with NO project was
// taken as "Studio with no project open": the chat's link to the screen's project and to the computer's copy was
// dropped, and the chat then ran in its project's CLOUD copy, because it still belonged to that project.
//
// That is what happened to the owner on 2026-12-02 in a Mastero project: a second app window opened on Studio's
// Project page, which starts on the project list and clears the app's "open project" (a store all windows share).
// From that moment every message of his chat went out with no project, while the chat's top bar still showed the
// project; the AI's file tools wrote to the cloud copy while he worked on his computer, his Files tab said "File not
// found", and the AI explained Mastero from the cloud's side ("my file tools work on the cloud copy").
//
// A chat stays with the project it started in (it is never moved to another, and never to "no project"). So for a
// chat that belongs to a project, a message that names none names that project: it is linked as if the app had sent
// it, and the place follows the computer the message came from. Only for the desktop app, where the place matters;
// the website always works in the cloud copy and already found the chat's project by itself.

const PROJECT_ID = /^[0-9a-f]{24}$/i;

/** True for a message that should be given its chat's own project (see above). */
export function takesChatProject({ clientApp, fromWebsite, hidden, grid, taskOrigin, projectId, sessionId, userId } = {}) {
  if (clientApp !== "desktop" || fromWebsite) return false; // the place matters only in the desktop app
  if (!sessionId || !userId) return false; // a chat made just now belongs to no project yet
  if (hidden || grid) return false; // an Incognito chat and a Share Grid chat are never linked to a project
  if (taskOrigin === "whatsapp") return false; // WhatsApp work keeps its own project rules
  return !PROJECT_ID.test(String(projectId || "")); // it names one already: nothing to add
}

/**
 * The lookup "which project does this chat belong to", kept a short while per chat so a chat with no project (most
 * Studio chats sent with none) costs one database read a minute, not one a message. `find(userId, sessionId)` gives
 * the project's id or null; when it throws nothing is kept and the answer is null (the message goes on as before).
 */
export function makeChatOwnProject(find, { keepMs = 60000, now = Date.now, max = 2000 } = {}) {
  const seen = new Map(); // `${userId}|${sessionId}` -> { at, id }
  const lookup = async (userId, sessionId) => {
    if (!userId || !sessionId) return null;
    const key = `${userId}|${sessionId}`;
    const kept = seen.get(key);
    if (kept && now() - kept.at < keepMs) return kept.id;
    let id;
    try { id = await find(String(userId), String(sessionId)); } catch { return null; }
    id = id && PROJECT_ID.test(String(id)) ? String(id) : null;
    if (seen.size >= max) seen.clear(); // (a full list is started again: every entry is only a saved read)
    seen.set(key, { at: now(), id });
    return id;
  };
  /** The chat was just linked to a project (or taken out of one): the next message reads it again. */
  lookup.forget = (userId, sessionId) => { seen.delete(`${userId}|${sessionId}`); };
  return lookup;
}
