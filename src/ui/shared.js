import { GUTENBERG, ARCHIVE, clamp } from "../constants.js";

export const TABS = ["gutenberg", "archive", "files", "mine"];
export const NAVS = ["biblioteca", "explorar", "marcadores"];
export const EXPLORE_TABS = ["gutenberg", "archive", "files"];
/** Whether this Kino has `kino.files` (0.9.82 and later): the tab of files on the device only shows where it can work. */
export const hasFiles = () => typeof kino === "object" && kino !== null && typeof kino.files === "object" && kino.files !== null;
export const TOC_TABS = ["chapters", "marks", "notes", "find"];
export const BUSY = (v) => [{ show: "loading" + v }, { hide: "content" + v }];
export const SIZES = ["p", "h4", "h3"];
export const fontOf = (s) => clamp(Number.isInteger(s.fs) ? s.fs : 0, 0, SIZES.length - 1);

// Node keys allow only A-Za-z0-9._~- (max 128); storage keys stay as they are.
export const nodeKey = (k) => k.replace(/[^A-Za-z0-9._~-]/g, "~").slice(0, 126);

export const cover = (key, icon, own) => ({
  type: "Image", key: "cv" + nodeKey(key), width: 48, aspect: "2:3", fit: "cover", alt: "Portada", altEn: "Cover",
  url: own || (key.startsWith("gb:") ? `${GUTENBERG}/cache/epub/${key.slice(3)}/pg${key.slice(3)}.cover.medium.jpg` : key.startsWith("ia:") ? `${ARCHIVE}/services/img/${encodeURIComponent(key.slice(3))}` : undefined),
  fallback: { type: "Icon", name: icon },
});

/** One book of a list: its cover, title and a line under it; a tap opens it, a long press (with [press]) opens the book's menu. */
export function tile(s, key, title, subtitle, press) {
  const v = s.v | 0;
  return {
    type: "ListTile", key: "t-" + nodeKey(key), title, titleEn: title, subtitle: subtitle || undefined, subtitleEn: subtitle || undefined,
    leading: cover(key, "bookmark", s.covers && s.covers[key]),
    onTap: { ui: BUSY(v), event: "openBook", arg: key },
    ...(press ? { onLongPress: { event: press === true ? "bookMenu" : press, arg: key } } : {}),
  };
}

export const skeleton = (v) => ({
  type: "Column", key: "loading" + v, hidden: true, padding: 16, gap: 12,
  children: [0, 1, 2].map((i) => ({ type: "Skeleton", key: "sk" + i, shape: "line", lines: 2 })),
});

export const empty = (key, icon, title, titleEn, text, textEn) => ({ type: "emptyState", key, icon, title, titleEn, text, textEn });

/** The place a page starts and where the next one does (Infinity for the last): the paragraphs a page holds. */
export const spanOf = (starts, page) => [starts[page], page < starts.length - 1 ? starts[page + 1] : Infinity];
