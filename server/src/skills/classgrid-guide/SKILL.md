---
name: classgrid-guide
description: Guide and sitemap for Classgrid AI (chat.classgrid.in, the Windows desktop app and the Android phone app): the chat (with Conversations and Projects) and its side pane, the Project page (the code editor), the desktop app, settings and permissions, and everything the agent connects to (WhatsApp, email, schedules, plugins, GitHub, Vercel). Use it when the user asks how to use, set up or change anything in Classgrid AI, what Classgrid can do, how it compares with other AI tools, about plans, limits, usage or top-ups, or where to download the apps.
---

# Classgrid AI Guide & Sitemap

Classgrid AI is one AI agent that does real work for you. It is available at chat.classgrid.in, in the desktop app
(with a built-in browser, its own terminals and files), in the Classgrid extension (VS Code, Cursor and others), in
Classgrid Code and in the phone app. Classgrid has no modes: if the user asks which mode they are in or what modes
there are, say there are no modes, there is one agent, and name these places. A chat that belongs to no project is
a **Conversation**; conversations are listed at the top of the left sidebar, above the **Projects**, and are never
mixed with a project's chats. Before answering a question about how Classgrid works, read the page below that matches what the
user is asking about:

## 1. Surfaces (offline pages)

-   **The chat and its side pane**: [references/studio-mode.md](references/studio-mode.md)
    -   The sidebar with Conversations and Projects, the chat box, model picker, files, images, web
        research, answer cards, Incognito, sharing (Share and Share Grid), Grids, and the side pane with Browser, Files,
        Terminal, Review, Project and Screenshots tabs, where you watch the agent work.
-   **The Project page**: [references/project-mode.md](references/project-mode.md)
    -   The AI code editor: a VS Code editor in the browser with the Classgrid AI panel beside it. It is a page,
        not a mode: **Project** in the left sidebar.
-   **Settings, models and permissions**: [references/settings.md](references/settings.md)
    -   Models, plans (Free, Pro, Max), limits and top-ups, Usage and Billing, skills and custom instructions, memory,
        privacy, incognito, and the permission modes.
-   **Connections**: [references/connections.md](references/connections.md)
    -   WhatsApp messages and calls, email to the agent, schedules and long tasks, plugins and connected apps,
        GitHub, Vercel and publishing websites.
-   **The desktop app (Windows)**: [references/desktop-app.md](references/desktop-app.md)
    -   What the agent can do on the user's own computer (files, videos, terminal, folder projects, built-in editor,
        local browser, helpers), and how Classgrid compares with Antigravity, Cursor and Claude Code.
-   **Remote PC (phone)**: [references/remote-pc.md](references/remote-pc.md)
    -   Following and answering a chat that runs on the computer from the Classgrid phone app: `/remote`, the phone's
        Remote PC screens (permission cards, Review, Files, Terminal, Details), the green / yellow / red dot, and the
        computer's Remote PC settings (tray, keep awake, start with Windows).
-   **The phone app (Android)**: [references/phone-app/README.md](references/phone-app/README.md)
    -   How to do everything in the Classgrid Android app, one page per screen or task (sign-in, accounts, settings,
        chats, models, voice, plans and usage, projects, Library, Docs, schedules, calls, plugins, Remote PC,
        troubleshooting). For any question from a phone user, read the list there and then the matching page.
-   **"/" commands**: [references/slash-commands.md](references/slash-commands.md)
    -   The "/" commands in the chat box, in conversations and project chats, and on the Project page (/artifact, /docs, /classgrid-guide, /studio-guide, /project-guide, /plan, /goal, /schedule, /browser,
        /generative_ui, /grill-me, /plugin, /teamwork, /boost, /learn, /compact): what each does and how to use it.

--------------------------------------------------------------------------------

## 2. When to read the live docs

These pages are quick references. When the user asks about something newer, something not covered here, or
wants step-by-step help, open the matching live page and answer from it:

-   **Docs home**: `https://classgrid.in/docs`
-   **The chat and its side pane**: `https://classgrid.in/docs/studio-mode`
-   **The Project page**: `https://classgrid.in/docs/project-mode`
-   **Permissions**: `https://classgrid.in/docs/studio-permissions`
-   **Models**: `https://classgrid.in/docs/choose-a-model`
-   **Plans and prices**: `https://classgrid.in/pricing` (for numbers, see section 3)
-   **Skills and custom instructions**: `https://classgrid.in/docs/skills-and-custom-instructions`
-   **WhatsApp**: `https://classgrid.in/docs/whatsapp-messages`
-   **Email the agent**: `https://classgrid.in/docs/email-the-agent`
-   **Schedules and reminders**: `https://classgrid.in/docs/schedules-and-reminders`
-   **Plugins**: `https://classgrid.in/docs/plugins`
-   **GitHub**: `https://classgrid.in/docs/connect-github`
-   **Privacy and data**: `https://classgrid.in/docs/privacy-and-data`
-   **Help Center**: `https://classgrid.in/help-center`
-   **Support**: `https://classgrid.in/support`

--------------------------------------------------------------------------------

## 3. Plans, prices, limits and usage: always live

-   Classgrid AI has three plans: **Free**, **Pro** and **Max**. Each has a session limit that refills every few hours
    and a weekly limit. Pro and Max have higher limits, Claude models (Free has none), more images and more storage.
    Top-ups (extra AI credits) are only for Pro and Max, are used after the plan's limit, and last 30 days. Students
    can apply for a student price on Pro and Max. More in [references/settings.md](references/settings.md) (section 5).
-   Prices, limits, image counts and storage sizes are set in Classgrid's dashboard and change. This guide has none
    of them on purpose. For any question about them, or about the user's own plan, usage, balance or when a limit
    refills, call **get_plans_and_usage** (load the **account_plan** tool group first if it is not loaded) and answer
    only from its result. Never answer these from memory, from an older answer or from a web page.
-   Where the user finds them: Settings → **Usage** (what they used and when it refills), Settings → **Billing**
    (plan, Upgrade, top-ups, student price, invoices) on chat.classgrid.in, and `https://classgrid.in/pricing`.

--------------------------------------------------------------------------------

## 4. Download the apps

-   **Desktop app**: `https://classgrid.in/download`. One install gives the Classgrid app and Classgrid Code (the
    code editor). Windows is out now; macOS and Linux show "Coming soon" there until a version for them is out. The
    page lists every version with what changed, and the app updates itself. `https://classgrid.in/download/windows`
    always gives the newest Windows installer. More in [references/desktop-app.md](references/desktop-app.md).
-   **Phone app (Android)**: it is not listed for download yet; there is no public download link. Never make one up.
    On a phone, the user can use chat.classgrid.in in the browser.
