# The chat and its side pane

This page is about the chat on chat.classgrid.in and in the desktop app (**Studio** in the left sidebar, chat.classgrid.in/c/studio). Classgrid has no modes: Classgrid AI is one agent. You chat with the agent, and the side pane on the right shows its live browser, files, terminal, screenshots and changes while it works. Every chat is either a **Conversation** (it belongs to no project) or a chat of a **Project**.

## 1. What it is

- The chat is the home screen of chat.classgrid.in (chat.classgrid.in/c/studio). There are no modes and nothing to switch: there is one agent, and your chats with no project (older ones too) are your **Conversations**. Old links (chat.classgrid.in/agent, /c and /c/agent) open the same chat here.
- It is an agent, not just a chatbot: it can search the web, read files, run code, make files and images, publish websites, send email, use connected apps and work in the background. No special commands are needed. While it works, the agent shows each step (searching, reading a file, running code), then replies with text, files, links or answer cards.
- The agent does the work itself: it browses websites, writes and changes code, runs commands and checks the result. There is no code editor on the chat page itself (it is on the Project page).
- Good for: everyday tasks (answers, research, files, images, emails, schedules, plugins), using websites for you (open, click, fill forms, compare), testing your running app, building or fixing a project by chat, reviewing a site's design.
- **Project** (the Project page, with the code editor): click **Project** in the left sidebar, under Calls. It has the same sidebar and search.
- Going between the Project page and the chat keeps the open chat. Any signed-in Classgrid AI user can use both.
- The chat and the Project page share the same projects and chats.
- The phone app (Android) has no side pane and no Project page: its chat list holds your conversations, and each project has its own **Chats** tab (see phone-app/README.md).

## 2. The screen

- **Sidebar** (left): **New Chat**, **Schedule** (your reminders), **Library** (your files), **Calls**, **Project** and **Search**, then your chats (section 3). Drag its edge to make it wider; double-click the edge to reset it. When the sidebar is collapsed to icons, dragging that strip fully to the left hides it; the sidebar button brings it back.
- **Chat** (middle): talk to the agent (the chat box is in section 4).
- **Side pane** (right): tabs that show the agent's work. It starts hidden.
  - **Show pane** (top right of the chat) opens it. It also opens by itself on **Browser** when the agent starts using the browser, and on **Files** when you click a file name in the chat.
  - Drag the line between chat and pane to resize. **Maximize pane** fills the screen and hides the chat; **Restore pane** brings the chat back. **Hide pane** closes it.
  - A narrow pane shows tabs as icons only; hover to see the name. Open tabs and the pane's open/closed state are kept after a page refresh.

## 3. Conversations and projects in the sidebar

- The chat list has these sections, from the top: **Pinned**, **Conversations**, **Mastero projects** (when you have finished Mastero projects) and **Projects**.
- **Conversations** are the chats that belong to no project: the chats you start with no project picked, the chats from the phone app, and older chats with no project. They sit above the projects and are never mixed with a project's chats.
- Each project lists its own chats under its name. A conversation is never listed under a project.
- The filter icon on the list (**Display options**): **Group By**, **Sort Conversations**, **Sort Projects**, **Show** (**All**, or turn **Conversations**, **Mastero projects** and **Projects** on or off one by one, to see only the conversations, only the projects, or everything; at least one stays on), **Filter** (**Unread only**, **Hide empty projects**, **Only the open project**), **Display**, **Auto Pin**, **Archived Only** and **Mark All as Read**.
- **Search** opens a search box for your chats, starting on **Conversations**.
- Hover a chat for **Archive chat** and **Pin chat** / **Unpin chat** (up to 5 pinned chats). Its menu has **Share**, **Rename**, **Pin chat** / **Unpin chat** and **Delete** (**Leave chat** for a chat someone shared with you). Shared chats (Share Grid) have a small star next to their name.
- A new chat is a conversation unless you pick a project with the project button above the chat box (section 7).

## 4. The chat box

- **Enter** sends. **Shift+Enter** adds a new line. The **Expand input** button makes the box bigger.
- Typing shows formatting: **Ctrl+B** bold, **Ctrl+I** italic, **Ctrl+E** inline code, **Ctrl+K** add a link.
- **Attach file** (paperclip): how many files one message can carry depends on the person's plan. For the number, guide the person to open the pricing page, https://classgrid.in/pricing, which always has the latest limits.
- **AI Hub** (sliders icon): **Plugins**, **Images**, **Skills** and **Connected apps**. Your usage is in Settings → **Usage**, and your plan and top-ups in Settings → **Billing**.
- **Dictate** (mic): speak, and your words are typed into the box to check before sending.
- **Paste**: pasted files and images are attached. Very long pasted text (over about 600 words) becomes a **Pasted text** chip instead of filling the box; up to 2 long texts per message.
- **Stop generating** stops the current answer.
- On your own message: **Edit Message** to change it and ask again. On an answer: **Copy response**, **Helpful**, **Not helpful** and **Reply to message**.
- "/" commands work in every chat on the website and in the desktop app: see slash-commands.md.

### The @ menu

Type **@** in the box to open a quick menu:

- **Add photos & files** ("Upload from computer")
- **Add from library** ("Browse and search your files")
- **Create image** ("Visualize anything")
- **Web search** ("Find real-time news and info")
- **Deep research** ("Get a detailed report")
- Your plugins, such as Gmail, Notion or GitHub

### The model picker

- It sits next to the mic and starts on **Auto** ("Picks the best model for each message").
- Groups: **Claude** (Haiku 5.5, Sonnet 5.5, Opus 5.5, Fable 5.2 and Fable 5.1), **Gemini**, **Kimi and Amazon** (Kimi K3, Kimi K2.5, Nova 2 Lite, Ergo 1.0) and **DeepSeek** (V4.1 Flash). Every model sees images but Ergo 1.0. New models show a **New** badge.
- Classgrid can turn any model off. A model that is off is not shown; if it was picked, the chat goes back to Auto.
- Your plan decides which models you can pick. Claude models come with **Pro** and **Max** (Free has none), and **Claude Fable 5.2 and Fable 5.1** can use a share of the plan's weekly Claude limit. A model outside your plan has a lock and a tag with the plans that include it; clicking it shows how to upgrade.
- The pick is remembered, and you can change it for any message mid-chat. Every model keeps the same tools.

## 5. What the agent can do in any chat

- **Answer cards**: charts, diagrams, flashcards, quizzes, follow-up questions, planners (with **Set reminders**), countdowns, timetables, plan cards, live weather, market, map and clock cards, review/score/rating cards, copy-ready blocks, action cards and small interactive widgets (polls, calculators, games). Ask by name: "as a chart".
- **Files and documents**: reads PDF, Word, PowerPoint (with speaker notes), Excel/CSV, text, images, audio (to text) and video (speech to text). It remembers files in the chat for follow-ups.
- **Library**: every upload and every file the AI makes (PDF, Word, Excel, PowerPoint). Search, date filter, sort and a storage meter. Reuse a file with **@** > **Add from library**.
- **Images**: ask, or use **@** > **Create image**. Images are kept in the **AI Hub** under **Images**. Image making has its own limit, set by your plan (Pro and Max make more images). It can add text or a logo on top using the code sandbox.
- **Web research**: always on, no switch needed. Answers show numbered [n] citations. Paste a link to have it read the page; paste a YouTube link to get a summary.
- **Long tasks**: the agent can pause, wake up later and carry on for up to 48 hours, even with the tab closed. Results come on WhatsApp or email with a link to the chat. If you reach your plan's limit, the task is paused, not deleted, and carries on when the limit refills.
- **Incognito**: the ghost **Incognito chat** button at the top right of a new chat. It shows "You're incognito". Not saved to history or search, stays in this browser only, belongs to no project, and closing it deletes it for good. It still counts toward your plan's limits and can't be shared with Share Grid.

### Sharing a conversation

- A conversation has two sharing buttons at its top right, before its **⋮** menu: **Share Grid** (the icon with no label) and **Share**. A project's chat has no Share Grid.
- **Share** (read-only, public link): the button copies the link; the chat's menu in the sidebar > **Share** offers **Copy link**, **WhatsApp**, **LinkedIn** and **Email**.
- The page opens on share.classgrid.in with a "Shared by" line. Readers need no account and can't type or ask the AI.
- **Email** sends the chat to your own email only. Check for private details before sharing: anyone with the link can read it.
- **Share Grid**: up to 4 people, counting you, use one AI chat together. Invite by email, **Add from Grids** or **Copy invite link**. One person asks at a time; others see "Agent is responding to X". Incognito and Project chats can't be shared this way.
- **Ask Classgrid links**: `https://chat.classgrid.in/?q=YOUR_TEXT` (URL-encoded) opens the chat with that text ready in the box. Nothing is sent by itself, and it counts toward the reader's own plan.

### Grids (in short)

- Grids is Classgrid's messaging: one-to-one chats and groups with other Classgrid AI users (not WhatsApp).
- **Polls**: 2 to 10 options, with **Allow Multiple Answers**. **Message Options**: Priority (Normal, High, Urgent), **Auto-Delete At** and **Schedule For**. Scheduled messages wait in **Scheduled Messages**.
- **AI in Grids**: from your normal AI chat, the agent can summarise a group's recent messages (about the last 1 to 2 hours), create a poll and read results, draft and post a message, and send a file. It always asks "Should I send this to the group?" first, and asks before reading one-to-one chats.
- The agent can't post into a group on a schedule, and there is no AI bot inside groups.

## 6. Side pane tabs

- **+ (New tab)** opens the tab launcher: type in "Search tabs: browser, files, terminal, project…" and press Enter to open the first match. **X** on a tab closes it. Closing every tab shows the launcher.
- **Review**, **Files**, **Terminal**, **Project** and **Screenshots** open once (opening again switches to it). You can open several **Browser** tabs, but they all show the same live browser.
- **Browser**: the shared live browser (section 8).
- **Files**: the project's files, read-only.
  - Top bar shows **Workspace**, the project name and branch. While the agent writes: "Writing [file] +N". A file being written shows **Writing…**; a just-changed file gets a blue dot.
  - **Filter files…** box searches the tree; its folder button switches results between a flat list and **Show results in their folders**. Esc clears it.
  - Buttons: **Copy file**, **Hide file tree** / **Show file tree**, **Refresh**, and **⋮ More**: **Copy Content**, **Download File**, **Copy Path**, and **Show in GitHub** (only when the files come from a GitHub repo).
  - Click any part of the path bar to browse that folder. Pictures show as images (click to zoom). Very large files show only the first 1 MB.
  - Drag a file (from the tree or a file tab) onto the chat box to mention it as a chip; folders can't be dragged.
  - File names in the agent's answers (like `src/App.tsx` or `app.ts:25`) are chips: click to open the file, at that line if given.
- **Terminal**: every command the agent runs in this chat with its output. **Running** with a blue dot means a command is still going. **Clear** empties it. You can't type here; ask the agent to run a command.
- **Project**: cards for **GitHub** (Connected / Not connected / No repo, repo link, working branch, open pull request), **Vercel**, **Last commit** and **History** (click a commit to open it on GitHub). **Open in Project** and **Refresh** at the top.
- **Screenshots**: every screenshot the agent took in this chat, newest first, plus your full page screenshots. Click one to view large: **Older** / **Newer** (or ← →), **Download**, **Open the page**, Esc to close.

## 7. Projects

- On a new chat, click the project button above the chat box (it shows the project's name, or **Conversations** when no project is picked):
  - **Search projects** and pick one under **Recent**, or choose **Conversations** to chat without a project.
  - **New project**: give a **Name**, then **Start without a repo** or **Link a GitHub repo**.
  - Hover a project to **Rename**, **Link a repo** / **Change repo**, or **Delete** it (you type the project name to confirm; its code stays on GitHub).
- On the website the list has only cloud projects (with a GitHub repo). In the desktop app it is split into two groups: **This PC** (folders on this computer) and **Cloud**. Folder projects, their chats and their groups never show on the website.
- Picking a project here also makes it the open project on the Project page. Changing project starts a new chat.
- Classgrid then gets the code ready: "Downloading [name] from GitHub…" or "Getting [name] ready…".
- GitHub must be connected (and the Classgrid app installed on the repo) to open a project. Both are set up on the Project page only; the chat shows a **Go to Project** button when something is missing.
- The browser works without a project, in a conversation too. **Files**, the terminal, your dev server and **Review** need one.
- **Push**: when the project has a repo, a **Push** button sits in the pane's tab bar. Write **What did you change?** and click **Push changes**.
  - Normal accounts: changes go to a `classgrid/` branch and one open pull request per project; new pushes join that pull request until it is merged.
  - You can ask the agent to push straight to main with your own GitHub account. Some accounts always push straight to main; the push result says where it went.
- Backups: after about 30 minutes with no use, Classgrid removes the project's working copy. Unpushed work is first saved to a `classgrid-backup-...` branch on GitHub (a project with no repo first gets its own private repo). Next time you see: "Your unpushed work from last time was saved on GitHub, in the branch [branch]."

## 8. The live browser

- A real Chrome browser running in the cloud, just for you. You and the agent share it.
- The agent can open a site (a plain phrase opens a Google search), click, type, press keys, scroll, go back, wait, take a screenshot and read the page's text and links. It sees a screenshot after each step.
- While the agent works: a blue pointer labelled with what it's doing, a blue ring where it clicks, and a blue border with "The agent is using the browser". You can't use the browser then; control comes back a few seconds after the answer ends.
- When it's yours: click, scroll and type on the page, **Back**, **Forward**, **Reload**, the address bar ("Search or enter a website"), **Save a screenshot**, **Full page screenshot** (saved to **Screenshots**), **Open in a new tab**.
- Sign-ins: type passwords yourself in the **Browser** tab. The agent never types passwords, card numbers or OTPs, and never pays, buys, sends, posts or deletes for you; it stops and asks. Captchas and login walls make it stop and tell you.
- Sign-ins are remembered across your chats. Each chat reopens on its own last page; a new chat starts empty.
- Dev server: ask "Start the dev server and open it in the browser." It runs in the background (seen in **Terminal**) and opens at localhost. Only your own live browser can reach it, and it must be started in the same chat.
- After about 30 minutes with nobody using or watching it, the browser shuts down; sign-ins and last pages are kept.
- Only on the chat page, in the side pane (not on the Project page, and not in the phone app). Messages: "Starting your browser…" (wait), "The browser could not start" (**Try again**), "Not connected. Refresh the page." (refresh).

## 9. Helpers and the scratchpad

- For big jobs the agent writes a plan in the chat's scratchpad and sends helpers that work at the same time (up to 5 per chat).
- Helpers share your one live browser and your project, follow your permission mode (their cards show in the same chat), use credits like the chat, and never push to GitHub.
- Helper model: the one you name ("Use Claude Sonnet 5.5 for the helpers"); otherwise Claude Sonnet 5.5 for hard sites and DeepSeek V4.1 Flash for simple ones. If a model is busy, Classgrid tries another.
- Scratchpad: one per chat, kept 7 days, up to 20,000 characters, read by the agent and helpers only.

## 10. Permissions

- The shield sits in the chat box, left of the model picker. Hover: "Permissions: [mode]". Click to change. It hides when the chat column is very narrow. Default is **Default**; your choice is remembered.
- **Request Review**: "Every command asks you first." Every command, code run, push, repo change and browser open/type/click/key asks.
- **Default**: "Asks before sensitive actions." Asks for risky commands (installs, `git commit`, `mv`, `curl`, `docker`...), destructive ones, pushing, creating or changing a GitHub repo, opening a website and typing into a page. Clicks, key presses, other commands and code runs go ahead.
- **Auto**: "Asks only before destructive actions." Asks only for destructive commands (`rm`, `sudo`, `git push`, `git reset --hard`, drop table...) and pushing.
- **Turbo**: "Runs everything without asking."
- Never asks in any mode: creating, editing and reading files; scrolling, reading pages and screenshots; sending helpers. Check file changes in **Review**.
- The permission card (above the chat box) shows the question and the exact command, site or text:
  - **1. Yes, allow this time** · **2. Yes, and always allow [this] in this chat** · **3. Yes, and always allow [this]** (every chat) · **4. No** with an optional note · **Skip** (or the X).
  - Keys 1-4 pick, Enter sends, Esc skips; double-click 1-3 to send at once.
  - "Always allow" covers one kind of thing: the exact same command, one website, all typing, all clicks, all key presses, one code language, all pushes, all new repos or all repo setting changes.
  - No answer in 30 minutes means it doesn't run. If sending fails: "Could not send your answer".

## 11. Review and undo changes

- Classgrid snapshots your code before every answer. Under an answer that changed files: "3 files changed +42 -7"; click to list files, click a file to open it.
- **Review** tab (or **Overview → Review**): pick **Newest answer** or **Answer N of M**; **Reject all**, **Accept all**, **Reject file** per file; **Find** (with **Aa**, whole word, **.***); files list toggle; **Refresh**.
- **⋮ View options**: **View split diff**, **Hide whitespace changes**, **Expand all** / **Collapse all**, **Collapse unchanged lines**.
- Rejecting puts files back as they were before that answer and can't be undone. **Accept all** only marks the answer as kept; use **Push** to save to GitHub.
- To undo a whole answer (including later changes), hide the side pane, click **Open** to continue the chat on the Project page, then **Undo** in the files changed box.
- After the 30-minute cleanup, older answers can't be reviewed: "This answer's changes can't be reviewed anymore."

## 12. Chat top-right buttons, question dots and the queue

- With the side pane hidden, a started chat shows these buttons at the top right (a conversation also has **Share Grid** and **Share** before them, section 5):
  - **⋮ Chat options**: **Rename**, **Pin** / **Unpin**, **Archive**, **Archived chats** (archived chats are kept; **Unarchive** brings one back), **Copy** (**Copy link**, **Copy chat**, **Copy chat ID**) and **Delete**.
  - **Open** ("Open in Project"): opens this chat on the Project page with its project.
  - **Overview**: jumps to **Review**, **Files** or **Terminal**, and shows how many **Background commands** are running.
- Question dots: small marks on the chat's left edge, one per recent question (older ones grouped into bars). Hover to see the question, "N of M" and its time; click to jump there. They hide when the chat is narrow.
- Message queue: messages sent while the agent is answering wait as "N queued" above the chat box and go one at a time, in order, so only one answer runs in a chat at once. Click **N queued** to show or hide the list. Hover a queued message to **Send** it next (before the others) or cancel it (X).

## 13. FAQ

- **Which mode am I in? Where is Agent mode?** Classgrid has no modes. Classgrid AI is one agent, at chat.classgrid.in, in the desktop app (with its built-in browser), in the Classgrid extension (VS Code, Cursor and others), in Classgrid Code and in the phone app. Chats with no project are under **Conversations** at the top of the sidebar, and old Agent links open here.
- **Where are my chats that belong to no project?** Under **Conversations**, above the projects. To see only them, open **Display options** > **Show** and turn off **Mastero projects** and **Projects**; **All** brings everything back.
- **I sent a message while the agent was busy. Is it lost?** No. It waits in the queue and goes after the current answer. Click **Send** on it to make it go next, or cancel it (X) to drop it.
- **A model I used is missing from the picker.** Classgrid has turned it off for now. Pick another model or use Auto.
- **Does the agent keep working if I close the tab?** Long tasks do, for up to 48 hours, and send the result to you.
- **Can I get an Incognito chat back?** No. Closing it deletes it. Copy anything you need first.
- **Share link or Share Grid?** A share link lets anyone read the chat. Share Grid lets up to 4 invited people chat and ask the AI together.
- **Can I edit files myself on the chat page?** No, the **Files** tab is read-only. Ask the agent, or click **Open** and edit on the Project page.
- **Do I need GitHub?** To open a project, yes. For a conversation and the live browser without a project, no.
- **Why can't I type in the terminal?** It only shows the agent's commands. Ask the agent, for example "Run the tests."
- **How do I undo an "Always allow"?** There is no button for it yet; contact support through Support Tickets.
- **Is "Accept all" the same as saving?** No. It only marks the changes as kept; **Push** saves to GitHub.
