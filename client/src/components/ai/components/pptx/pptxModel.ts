// Reading a .pptx in the browser: it is a zip of XML, so JSZip opens it and the browser's own DOMParser reads the
// parts. Nothing leaves the app and no outside viewer is used (owner, 2026-11-29).
//
// What is read: ppt/presentation.xml (slide size and slide order), each ppt/slides/slideN.xml (the shapes), the
// slide's _rels (its pictures), and the slide layout / master / theme behind it (background, fonts, colours).
import JSZip from "jszip";

export type PptxColor = { hex: string; alpha?: number } | null;

export type PptxRun = {
  text: string;
  size?: number; // points
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: PptxColor;
  font?: string;
};

export type PptxPara = {
  runs: PptxRun[];
  align?: "l" | "ctr" | "r" | "just";
  level?: number;
  bullet?: boolean;
  lineSpacing?: number; // multiple of the font size
  spaceBefore?: number; // points
};

export type PptxShape = {
  id: string;
  kind: "text" | "picture" | "table" | "shape";
  // in EMU, relative to the slide's top-left corner
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number; // degrees
  flipH?: boolean;
  flipV?: boolean;
  fill?: PptxColor;
  line?: { color?: PptxColor; width?: number } | null;
  geometry?: string; // prstGeom, e.g. rect, roundRect, ellipse
  radius?: number; // for roundRect, in EMU
  paras?: PptxPara[];
  inset?: { l: number; t: number; r: number; b: number };
  anchor?: "t" | "ctr" | "b";
  image?: { src: string; w: number; h: number }; // data URL and its own pixel size
  table?: { cols: number[]; rows: { h: number; cells: PptxShape[] }[] };
  children?: PptxShape[]; // a group
};

export type PptxSlide = {
  index: number;
  background?: PptxColor;
  shapes: PptxShape[];
  notes?: string;
};

export type PptxDeck = {
  width: number; // EMU
  height: number; // EMU
  slides: PptxSlide[];
};

const EMU_PER_PT = 12700;
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const num = (v: string | null | undefined, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const kids = (el: Element | null | undefined, name: string): Element[] =>
  el ? Array.from(el.children).filter((c) => c.localName === name) : [];

const kid = (el: Element | null | undefined, name: string): Element | null =>
  el ? Array.from(el.children).find((c) => c.localName === name) || null : null;

const attr = (el: Element | null | undefined, name: string): string | null =>
  el ? el.getAttribute(name) : null;

// "1/2" -> 0.5, "50%" -> 0.5
const fraction = (v: string | null | undefined): number | undefined => {
  if (!v) return undefined;
  if (v.endsWith("%")) return num(v.slice(0, -1)) / 100;
  const [a, b] = v.split("/");
  if (b) return num(a) / num(b, 1);
  return num(v);
};

const parseXml = (text: string): Document => new DOMParser().parseFromString(text, "application/xml");

// ── relationships ────────────────────────────────────────────────────────────────────────────────────────────
type Rels = Record<string, string>; // rId -> target path inside the zip

function readRels(xml: string | null, baseDir: string): Rels {
  const out: Rels = {};
  if (!xml) return out;
  const doc = parseXml(xml);
  for (const rel of Array.from(doc.getElementsByTagName("Relationship"))) {
    const id = rel.getAttribute("Id");
    const target = rel.getAttribute("Target") || "";
    if (!id || !target) continue;
    if (rel.getAttribute("TargetMode") === "External") continue;
    out[id] = resolvePath(baseDir, target);
  }
  return out;
}

function resolvePath(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (baseDir ? baseDir.split("/") : []).concat(target.split("/"));
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf("/"));

// ── colours ──────────────────────────────────────────────────────────────────────────────────────────────────
type Theme = {
  colors: Record<string, string>;
  majorFont?: string;
  minorFont?: string;
};

function readTheme(xml: string | null): Theme {
  const theme: Theme = { colors: {} };
  if (!xml) return theme;
  const doc = parseXml(xml);
  const scheme = doc.getElementsByTagName("a:clrScheme")[0] || doc.getElementsByTagName("clrScheme")[0];
  if (scheme) {
    for (const slot of Array.from(scheme.children)) {
      const name = slot.localName;
      const srgb = kid(slot, "srgbClr");
      const sys = kid(slot, "sysClr");
      const hex = attr(srgb, "val") || attr(sys, "lastClr");
      if (hex) theme.colors[name] = hex.toUpperCase();
    }
  }
  const fontScheme = doc.getElementsByTagName("a:fontScheme")[0] || doc.getElementsByTagName("fontScheme")[0];
  if (fontScheme) {
    const major = kid(fontScheme, "majorFont");
    const minor = kid(fontScheme, "minorFont");
    theme.majorFont = attr(kid(major, "latin"), "typeface") || undefined;
    theme.minorFont = attr(kid(minor, "latin"), "typeface") || undefined;
  }
  return theme;
}

// A colour element (srgbClr / schemeClr / sysClr / prstClr) -> hex
function readColor(el: Element | null, theme: Theme): PptxColor {
  if (!el) return null;
  const srgb = kid(el, "srgbClr");
  if (srgb) return { hex: (attr(srgb, "val") || "000000").toUpperCase(), alpha: readAlpha(srgb) };
  const scheme = kid(el, "schemeClr");
  if (scheme) {
    const name = attr(scheme, "val") || "";
    const hex = theme.colors[name] || theme.colors[mapSchemeName(name)] || "000000";
    return { hex: hex.toUpperCase(), alpha: readAlpha(scheme) };
  }
  const sys = kid(el, "sysClr");
  if (sys) return { hex: (attr(sys, "lastClr") || "000000").toUpperCase(), alpha: readAlpha(sys) };
  const prst = kid(el, "prstClr");
  if (prst) return { hex: presetColor(attr(prst, "val") || "black"), alpha: readAlpha(prst) };
  return null;
}

function mapSchemeName(name: string): string {
  // "tx1"/"bg1" are aliases of dk1/lt1 in the theme
  if (name === "tx1") return "dk1";
  if (name === "bg1") return "lt1";
  if (name === "tx2") return "dk2";
  if (name === "bg2") return "lt2";
  return name;
}

function readAlpha(el: Element): number | undefined {
  const alpha = kid(el, "alpha");
  if (!alpha) return undefined;
  const v = num(attr(alpha, "val"), 100000);
  return v / 100000;
}

const PRESET: Record<string, string> = {
  black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF",
  yellow: "FFFF00", gray: "808080", grey: "808080", orange: "FFA500", purple: "800080",
};

const presetColor = (name: string) => PRESET[name.toLowerCase()] || "000000";

// ── text ─────────────────────────────────────────────────────────────────────────────────────────────────────
function readParagraphs(body: Element | null, theme: Theme, defaults: { size?: number; font?: string }): PptxPara[] {
  if (!body) return [];
  const out: PptxPara[] = [];
  for (const p of kids(body, "p")) {
    const pPr = kid(p, "pPr");
    const runs: PptxRun[] = [];
    for (const child of Array.from(p.children)) {
      if (child.localName === "r" || child.localName === "fld") {
        const rPr = kid(child, "rPr");
        const t = kid(child, "t");
        const text = t?.textContent || "";
        if (!text) continue;
        runs.push(readRun(rPr, text, theme, defaults));
      } else if (child.localName === "br") {
        runs.push({ text: "\n" });
      }
    }
    const lnSpc = kid(pPr, "lnSpc");
    const spcBef = kid(pPr, "spcBef");
    out.push({
      runs,
      align: (attr(pPr, "algn") as PptxPara["align"]) || undefined,
      level: num(attr(pPr, "lvl"), 0),
      bullet: !!kid(pPr, "buChar") || !!kid(pPr, "buAutoNum"),
      lineSpacing: lnSpc ? fraction(attr(kid(lnSpc, "spcPct"), "val")) : undefined,
      spaceBefore: spcBef ? num(attr(kid(spcBef, "spcPts"), "val")) / 100 : undefined,
    });
  }
  return out;
}

function readRun(rPr: Element | null, text: string, theme: Theme, defaults: { size?: number; font?: string }): PptxRun {
  const sz = attr(rPr, "sz");
  const solid = kid(rPr, "solidFill");
  return {
    text,
    size: sz ? num(sz) / 100 : defaults.size,
    bold: attr(rPr, "b") === "1",
    italic: attr(rPr, "i") === "1",
    underline: attr(rPr, "u") && attr(rPr, "u") !== "none" ? true : undefined,
    color: solid ? readColor(solid, theme) : undefined,
    font: attr(kid(rPr, "latin"), "typeface") || defaults.font,
  };
}

// ── shapes ───────────────────────────────────────────────────────────────────────────────────────────────────
type Ctx = {
  zip: JSZip;
  theme: Theme;
  rels: Rels;
  images: Map<string, { src: string; w: number; h: number }>;
  defaults: { size?: number; font?: string };
};

function readXfrm(el: Element | null): { x: number; y: number; w: number; h: number; rotation?: number; flipH?: boolean; flipV?: boolean } {
  const xfrm = kid(el, "xfrm");
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  return {
    x: num(attr(off, "x")),
    y: num(attr(off, "y")),
    w: num(attr(ext, "cx")),
    h: num(attr(ext, "cy")),
    rotation: attr(xfrm, "rot") ? num(attr(xfrm, "rot")) / 60000 : undefined,
    flipH: attr(xfrm, "flipH") === "1",
    flipV: attr(xfrm, "flipV") === "1",
  };
}

function readFill(spPr: Element | null, theme: Theme): PptxColor {
  if (!spPr) return null;
  const solid = kid(spPr, "solidFill");
  if (solid) return readColor(solid, theme);
  const grad = kid(spPr, "gradFill");
  if (grad) {
    const stops = kids(kid(grad, "gsLst"), "gs");
    const first = stops[0] ? readColor(kid(stops[0], "srgbClr") ? stops[0] : stops[0], theme) : null;
    if (first) return first;
  }
  return null;
}

function readLine(spPr: Element | null, theme: Theme): PptxShape["line"] {
  const ln = kid(spPr, "ln");
  if (!ln) return null;
  if (kid(ln, "noFill")) return null;
  const solid = kid(ln, "solidFill");
  const color = solid ? readColor(solid, theme) : null;
  const width = attr(ln, "w") ? num(attr(ln, "w")) / EMU_PER_PT : undefined;
  if (!color && !width) return null;
  return { color: color || undefined, width };
}

async function imageFor(ctx: Ctx, target: string): Promise<{ src: string; w: number; h: number } | null> {
  const cached = ctx.images.get(target);
  if (cached) return cached;
  const file = ctx.zip.file(target);
  if (!file) return null;
  const bytes = await file.async("uint8array");
  const ext = (target.split(".").pop() || "").toLowerCase();
  const mime =
    ext === "png" ? "image/png" :
    ext === "jpg" || ext === "jpeg" ? "image/jpeg" :
    ext === "gif" ? "image/gif" :
    ext === "svg" ? "image/svg+xml" :
    ext === "bmp" ? "image/bmp" :
    ext === "webp" ? "image/webp" :
    ext === "tif" || ext === "tiff" ? "image/tiff" : "application/octet-stream";
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as unknown as number[]);
  }
  const src = `data:${mime};base64,${btoa(binary)}`;
  // the picture's own pixel size, so it is never stretched oddly
  const size = await new Promise<{ w: number; h: number }>((resolve) => {
    if (mime === "image/svg+xml") { resolve({ w: 0, h: 0 }); return; }
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = src;
  });
  const out = { src, ...size };
  ctx.images.set(target, out);
  return out;
}

async function readShape(sp: Element, ctx: Ctx): Promise<PptxShape | null> {
  const tag = sp.localName;
  if (tag === "grpSp") {
    const grpSpPr = kid(sp, "grpSpPr");
    const box = readXfrm(grpSpPr);
    const children: PptxShape[] = [];
    for (const child of Array.from(sp.children)) {
      if (child.localName === "sp" || child.localName === "pic" || child.localName === "graphicFrame" || child.localName === "grpSp") {
        const made = await readShape(child, ctx);
        if (made) children.push(made);
      }
    }
    return { id: attr(sp, "id") || "", kind: "shape", ...box, children };
  }

  if (tag === "pic") {
    const spPr = kid(sp, "spPr");
    const box = readXfrm(spPr);
    const blip = sp.getElementsByTagName("a:blip")[0];
    const embed = attr(blip, "r:embed") || attr(blip, "embed");
    const target = embed ? ctx.rels[embed] : undefined;
    const image = target ? await imageFor(ctx, target) : null;
    return {
      id: attr(sp, "id") || "",
      kind: "picture",
      ...box,
      line: readLine(spPr, ctx.theme),
      image: image || undefined,
    };
  }

  if (tag === "graphicFrame") {
    const box = readXfrm(kid(sp, "xfrm"));
    const table = sp.getElementsByTagName("a:tbl")[0];
    if (table) {
      const grid = kids(kid(table, "tblGrid"), "gridCol").map((c) => num(attr(c, "w")));
      const rows: { h: number; cells: PptxShape[] }[] = [];
      for (const tr of kids(table, "tr")) {
        const cells: PptxShape[] = [];
        for (const tc of kids(tr, "tc")) {
          const tcPr = kid(tc, "tcPr");
          const fill = readFill(tcPr, ctx.theme);
          cells.push({
            id: attr(tc, "id") || "",
            kind: "text",
            x: 0, y: 0, w: 0, h: 0,
            fill,
            line: readLine(tcPr, ctx.theme),
            paras: readParagraphs(kid(tc, "txBody"), ctx.theme, ctx.defaults),
            inset: { l: 91440, t: 45720, r: 91440, b: 45720 },
            anchor: "t",
          });
        }
        rows.push({ h: num(attr(tr, "h")), cells });
      }
      return { id: attr(sp, "id") || "", kind: "table", ...box, table: { cols: grid, rows } };
    }
    return null;
  }

  // a plain shape (sp): text box, autoshape, placeholder
  const spPr = kid(sp, "spPr");
  const box = readXfrm(spPr);
  const prst = kid(spPr, "prstGeom");
  const geometry = attr(prst, "prst") || undefined;
  const avLst = kid(prst, "avLst");
  const adj = avLst ? kid(avLst, "gd") : null;
  const radius = adj ? fraction(attr(adj, "fmla")?.replace("val ", "")) : undefined;
  const body = kid(sp, "txBody");
  const bodyPr = kid(body, "bodyPr");
  const paras = readParagraphs(body, ctx.theme, ctx.defaults);
  const hasText = paras.some((p) => p.runs.some((r) => r.text.trim()));
  const fill = readFill(spPr, ctx.theme);
  const line = readLine(spPr, ctx.theme);
  const inset = {
    l: num(attr(bodyPr, "lIns"), 91440),
    t: num(attr(bodyPr, "tIns"), 45720),
    r: num(attr(bodyPr, "rIns"), 91440),
    b: num(attr(bodyPr, "bIns"), 45720),
  };
  const anchor = (attr(bodyPr, "anchor") as PptxShape["anchor"]) || "t";
  if (!hasText && !fill && !line && !geometry) return null;
  return {
    id: attr(sp, "id") || "",
    kind: hasText ? "text" : "shape",
    ...box,
    fill,
    line,
    geometry,
    radius: radius !== undefined ? radius * Math.min(box.w, box.h) : undefined,
    paras,
    inset,
    anchor,
  };
}

// ── slide background ─────────────────────────────────────────────────────────────────────────────────────────
function readBackground(root: Element | null, theme: Theme): PptxColor {
  // (the background sits inside p:cSld, not directly under p:sld)
  const cSld = root ? Array.from(root.children).find((c) => c.localName === "cSld") || root : null;
  const bg = kid(cSld, "bg") || kid(root, "bg");
  if (!bg) return null;
  const bgPr = kid(bg, "bgPr");
  if (bgPr) {
    const solid = kid(bgPr, "solidFill");
    if (solid) return readColor(solid, theme);
    const grad = kid(bgPr, "gradFill");
    if (grad) {
      const stops = kids(kid(grad, "gsLst"), "gs");
      if (stops[0]) return readColor(stops[0], theme);
    }
  }
  return null;
}

// ── the deck ─────────────────────────────────────────────────────────────────────────────────────────────────
export async function readPptx(bytes: Uint8Array): Promise<PptxDeck> {
  const zip = await JSZip.loadAsync(bytes);
  const text = async (path: string) => {
    const f = zip.file(path);
    return f ? f.async("string") : null;
  };

  const presentation = await text("ppt/presentation.xml");
  if (!presentation) throw new Error("This file has no slides inside it.");
  const presDoc = parseXml(presentation);
  // (the slide size is in EMU; the element is p:sldSz, and its namespace prefix is not always "p")
  const sldSz = Array.from(presDoc.getElementsByTagName("*")).find((e) => e.localName === "sldSz") || null;
  const width = num(attr(sldSz, "cx"), 12192000);
  const height = num(attr(sldSz, "cy"), 6858000);

  const presRels = readRels(await text("ppt/_rels/presentation.xml.rels"), "ppt");
  const slidePaths: string[] = [];
  const idList = Array.from(presDoc.getElementsByTagName("*")).find((e) => e.localName === "sldIdLst") || null;
  for (const sldId of kids(idList, "sldId")) {
    const rid = attr(sldId, "r:id") || attr(sldId, "id");
    const target = rid ? presRels[rid] : undefined;
    if (target) slidePaths.push(target);
  }

  // theme: the first one is the deck's own
  const themePath = Object.values(presRels).find((p) => p.includes("theme/")) || "ppt/theme/theme1.xml";
  const theme = readTheme(await text(themePath));
  const defaults = { size: 18, font: theme.minorFont };

  const images = new Map<string, { src: string; w: number; h: number }>();
  const slides: PptxSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const path = slidePaths[i] as string;
    const xml = await text(path);
    if (!xml) { slides.push({ index: i, shapes: [] }); continue; }
    const doc = parseXml(xml);
    const rels = readRels(await text(`${dirOf(path)}/_rels/${path.split("/").pop()}.rels`), dirOf(path));
    const ctx: Ctx = { zip, theme, rels, images, defaults };

    // background: the slide's own, else its layout's, else its master's
    let background = readBackground(doc.documentElement, theme);
    if (!background) {
      const layoutRel = Object.entries(rels).find(([, t]) => t.includes("slideLayouts/"));
      if (layoutRel) {
        const layoutPath = layoutRel[1];
        const layoutXml = await text(layoutPath);
        if (layoutXml) {
          const layoutDoc = parseXml(layoutXml);
          background = readBackground(layoutDoc.documentElement, theme);
          if (!background) {
            const layoutRels = readRels(await text(`${dirOf(layoutPath)}/_rels/${layoutPath.split("/").pop()}.rels`), dirOf(layoutPath));
            const masterRel = Object.entries(layoutRels).find(([, t]) => t.includes("slideMasters/"));
            if (masterRel) {
              const masterXml = await text(masterRel[1]);
              if (masterXml) background = readBackground(parseXml(masterXml).documentElement, theme);
            }
          }
        }
      }
    }

    const spTree = Array.from(doc.getElementsByTagName("*")).find((e) => e.localName === "spTree") || null;
    const shapes: PptxShape[] = [];
    if (spTree) {
      for (const child of Array.from(spTree.children)) {
        if (child.localName === "sp" || child.localName === "pic" || child.localName === "graphicFrame" || child.localName === "grpSp") {
          const made = await readShape(child, ctx);
          if (made) shapes.push(made);
        }
      }
    }
    slides.push({ index: i, background, shapes });
  }

  return { width, height, slides };
}
