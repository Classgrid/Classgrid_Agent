// chat.classgrid.in, or the desktop app (it shows the same chat.classgrid.in screens from this computer)
// (the website run on this computer for testing, localhost in a dev build, counts as chat.classgrid.in too: without
// this its Audit Logs page was "Page Not Found" there and only there; owner, 2026-12-03)
export const isChatHost = () => import.meta.env.VITE_DESKTOP === "1" || (typeof window !== "undefined" && (window.location.hostname.startsWith("chat.") || (import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(window.location.hostname))));
