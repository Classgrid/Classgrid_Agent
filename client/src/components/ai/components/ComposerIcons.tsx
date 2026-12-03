// Classgrid's own icons for the strip under Studio's message box (the new chat screen): Files and Plugins.
//
// Drawn for this app, on the same 24 grid as the lucide icons that stay beside them (FolderOpen, Monitor,
// ShieldCheck): outlines only, one colour (currentColor), round caps and joins, 1.75 stroke, 2.5 corners, nothing
// thinner than the stroke, so they stay clear at 16px on the dark and the light strip. They take `className` and
// `strokeWidth` like a lucide icon: <FilesIcon className="h-4 w-4" strokeWidth={1.75} />.
//
// Each has two drawings so the owner can choose; `FilesIcon` and `PluginsIcon` are the recommended ones.
//   Files A    two sheets, the front one with two lines of text: more than one document, at a glance
//   Files B    one sheet with a small round node where its corner would be (the joined node of Classgrid's logo)
//   Plugins A  a tile with a knob on top and a slot in its side: a piece that fits into another
//   Plugins B  a plug lying on its side: body, two pins, and its lead
import type { SVGProps } from "react";

export type ComposerIconProps = SVGProps<SVGSVGElement>;

function Icon({ children, strokeWidth = 1.75, ...props }: ComposerIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Files, drawing A: two sheets, the front one with two lines of text. */
export function FilesIconA(props: ComposerIconProps) {
  return (
    <Icon {...props}>
      {/* the sheet behind: only the part that shows, ending on the front sheet's edges */}
      <path d="M8.5 7V5.5A2.5 2.5 0 0 1 11 3h7a2.5 2.5 0 0 1 2.5 2.5V15a2.5 2.5 0 0 1-2.5 2.5h-2.5" />
      <rect x="3.5" y="7" width="12" height="14" rx="2.5" />
      <path d="M7 12h5" />
      <path d="M7 16h3" />
    </Icon>
  );
}

/** Files, drawing B: one sheet with a small round node at its top right corner. */
export function FilesIconB(props: ComposerIconProps) {
  return (
    <Icon {...props}>
      <path d="M12.5 3h-5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5v-8" />
      <circle cx="17.5" cy="5" r="2.25" />
      <path d="M9 12h6" />
      <path d="M9 16h3.5" />
    </Icon>
  );
}

/** Plugins, drawing A: a tile with a knob on top and a slot in its right side. */
export function PluginsIconA(props: ComposerIconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10.5A2.5 2.5 0 0 1 6.5 8H9a2.25 2.25 0 1 1 4 0h3.5a2.5 2.5 0 0 1 2.5 2.5v1.75a2.25 2.25 0 1 0 0 4V18.5a2.5 2.5 0 0 1-2.5 2.5h-10A2.5 2.5 0 0 1 4 18.5z" />
    </Icon>
  );
}

/** Plugins, drawing B: a plug on its side, with two pins and its lead. */
export function PluginsIconB(props: ComposerIconProps) {
  return (
    <Icon {...props}>
      <path d="M10 6h3a2.5 2.5 0 0 1 2.5 2.5v4A2.5 2.5 0 0 1 13 15h-3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      <path d="M15.5 8.5H20" />
      <path d="M15.5 12.5H20" />
      <path d="M8 10.5H6.5A2.5 2.5 0 0 0 4 13v5.5" />
    </Icon>
  );
}

/** The Files icon of the message box's strip (drawing A). */
export const FilesIcon = FilesIconA;
/** The Plugins icon of the message box's strip (drawing A). */
export const PluginsIcon = PluginsIconA;
