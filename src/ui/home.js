import { TOPICS } from "../home-data.js";
import * as ICON from "../icons.js";
import { cover, nodeKey, BUSY } from "./shared.js";

const SHOWN = 8;
/** One of our own pictures (src/icons.js) at [size] dp. */
export const pic = (key, data, size, alt, altEn) => ({ type: "Image", key, url: data, width: size, height: size, aspect: "1:1", fit: "contain", alt, altEn });
const txt = (key, es, en, extra) => ({ type: "Text", key, text: es, textEn: en, ...extra });
// A book's spine: the left corners tighter than the right ones (the design's 4px 8px 8px 4px).
const SPINE = { topStart: "small", bottomStart: "small", topEnd: "medium", bottomEnd: "medium" };
const head = (key, es, en, link) => ({
  type: "Row", key, crossAxisAlignment: "center", children: [
    txt(key + "-t", es, en, { style: "h3", bold: true, flex: 1 }),
    ...(link ? [{ type: "TextButton", key: key + "-l", labelText: link.es, labelTextEn: link.en, onPressed: link.event }] : []),
  ],
});

/** A cover with the book's title where the picture is missing (or still coming). */
export const bookCover = (key, title, own, width, height, sec) => ({
  ...cover(key, "bookmark", own), key: (sec + "-cv" + nodeKey(key)).slice(0, 128), width, height, borderRadius: SPINE, // keys are per section: a book can be in two
  fallback: {
    type: "Column", key: (sec + "-cvb" + nodeKey(key)).slice(0, 128), width, height, padding: 8, background: "primaryContainer", borderRadius: SPINE,
    children: [{ type: "Text", key: (sec + "-cvt" + nodeKey(key)).slice(0, 128), text: title, textEn: title, style: width >= 80 ? "h5" : "caption", bold: true, maxLines: 4 }],
  },
});

const bar = (key, fraction) => ({ type: "LinearProgressIndicator", key, value: fraction == null ? 0 : fraction });
const pctOf = (f) => Math.round(f * 100);

/** The pin card (as Kino Radio's): phone only, one answer ever. */
export const pinCard = () => ({
  type: "Column", key: "pin", background: "surfaceVariant", borderRadius: "large", padding: 16, gap: 12, children: [
    { type: "Row", key: "pin-r", gap: 12, crossAxisAlignment: "center", children: [pic("pin-i", ICON.homeAdd, 32, "Pantalla de inicio", "Home screen"), txt("pin-h", "Agrega el Lector de libros a tu pantalla de inicio", "Add Book reader to your home screen", { style: "p", bold: true, flex: 1 })] },
    txt("pin-s", "Ábrelo de un toque, sin buscarlo en Kino.", "Open it with one tap, without looking for it in Kino.", { style: "caption", color: "muted" }),
    {
      type: "Row", key: "pin-b", fill: true, justify: "end", gap: 8, children: [
        { type: "TextButton", key: "pin-no", labelText: "Ahora no", labelTextEn: "Not now", onPressed: { event: "pinNo" } },
        { type: "ElevatedButton", key: "pin-yes", icon: "add", labelText: "Agregar", labelTextEn: "Add", onPressed: { event: "pinYes" } },
      ],
    },
  ],
});

function hero(s, c) {
  // one line under the title, as the design's «Capítulo XXII · página 84 de 312»: author, chapter, how much is read
  const pct = c.fraction != null ? pctOf(c.fraction) : null;
  const line = {
    es: [c.author, c.chapter, pct != null ? `${pct} % leído` : ""].filter(Boolean).join(" · "),
    en: [c.author, c.chapter, pct != null ? `${pct}% read` : ""].filter(Boolean).join(" · "),
  };
  return {
    type: "Row", key: "hero", gap: 16, padding: 16, borderRadius: "large", background: "surface", border: { width: 1 }, crossAxisAlignment: "start", children: [
      bookCover(c.key, c.title, c.cover, 96, 160, "hero"),
      {
        type: "Column", key: "hero-c", flex: 1, gap: 4, children: [
          txt("hero-tag", "SEGUIR LEYENDO", "KEEP READING", { style: "label", bold: true, color: "primary" }),
          txt("hero-t", c.title, c.title, { style: "h3", bold: true, maxLines: 3 }),
          ...(line.es ? [txt("hero-p", line.es, line.en, { style: "caption", color: "muted", maxLines: 2 })] : []),
          ...(c.fraction != null ? [bar("hero-bar", c.fraction)] : []),
          // the design's compact gold pill under the progress, at the start
          { type: "Button", key: "hero-go", labelText: "Continuar", labelTextEn: "Continue", variant: "primary", borderRadius: "full", padding: { x: 16, y: 8 }, margin: { top: 4 }, alignSelf: "start", onPressed: { ui: BUSY(s.v | 0), event: "cont" } },
        ],
      },
    ],
  };
}

const shelfItem = (s, b) => ({
  type: "Column", key: "sh-" + nodeKey(b.key), gap: 4, width: 80, onTap: { ui: BUSY(s.v | 0), event: "openBook", arg: b.key }, children: [
    bookCover(b.key, b.title, b.cover, 80, 120, "shf"),
    bar("shb-" + nodeKey(b.key), b.fraction),
  ],
});

const welcome = () => ({
  type: "Column", key: "welcome", padding: 16, gap: 8, children: [
    pic("w-i", ICON.shelf, 48, "Estante", "Shelf"),
    txt("w-t", "Tu biblioteca de noche", "Your night library", { style: "h3", bold: true }),
    txt("w-s", "Aquí quedarán el libro que estés leyendo y tu estante. Empieza con un clásico o busca otro.", "The book you are reading and your shelf will be here. Start with a classic or search for another.", { style: "caption", color: "muted" }),
    { type: "button", key: "w-go", label: "Buscar un libro", labelEn: "Find a book", variant: "secondary", onTap: { event: "nav", arg: "explorar" } },
  ],
});

/** The classics' title follows the language of the books (Kino's): «Clásicos en español», "Classics in English". */
function classicsTitle(lang) {
  if (lang === "es") return ["Clásicos en español", "Classics in Spanish"];
  if (lang === "en") return ["Clásicos en inglés", "Classics in English"];
  return ["Clásicos", "Classics"];
}

function classics(s, lang) {
  const cl = s.cl;
  const [es, en] = classicsTitle(lang);
  const shown = s.clShown | 0 || SHOWN;
  const items = cl && cl.items ? cl.items.slice(0, shown) : [];
  const rows = items.map((b) => ({
    type: "ListTile", key: "cl-" + b.id, title: b.title, titleEn: b.title, subtitle: b.author || undefined, subtitleEn: b.author || undefined,
    trailing: txt("cltr-" + b.id, "Gutenberg", "Gutenberg", { style: "caption", color: "muted" }),
    leading: bookCover("gb:" + b.id, b.title, b.cover, 40, 64, "cls"), onTap: { ui: BUSY(s.v | 0), event: "openBook", arg: "gb:" + b.id },
  }));
  const body = !cl
    ? [{ type: "Column", key: "clsk", padding: 4, gap: 12, children: [0, 1, 2].map((i) => ({ type: "Skeleton", key: "clsk" + i, shape: "line", lines: 2 })) }]
    : [
      ...rows,
      ...(cl.error ? [txt("cl-err", cl.error, cl.error, { style: "caption", color: "error" }), { type: "button", key: "cl-retry", label: "Reintentar", labelEn: "Retry", variant: "secondary", onTap: "classicsLoad" }] : []),
      ...(!cl.error && rows.length === 0 ? [txt("cl-none", "Sin libros en este tema.", "No books on this topic.", { style: "caption", color: "muted" })] : []),
    ];
  const canMore = cl && !cl.error && (items.length < cl.items.length || (cl.more && cl.items.length < 32));
  return [
    head("clh", es, en, canMore ? { es: "Ver más", en: "See more", event: "classicsMore" } : null),
    // a sideways scroll gives the chips an unbounded width: Kino's chips then stay on one line
    {
      type: "SingleChildScrollView", key: "topicsScroll", direction: "horizontal", children: [{
        type: "Chips", key: "topics", value: TOPICS.some((t) => t.key === s.topic) ? s.topic : "all", onChanged: "topic",
        options: TOPICS.map((t) => ({ value: t.key, label: t.es, labelEn: t.en })),
      }],
    },
    ...body,
    ...(canMore ? [{ type: "button", key: "cl-more", label: "Ver más", labelEn: "See more", variant: "text", onTap: "classicsMore" }] : []),
  ];
}

/** The home: [x] = { cont, shelf, pin, lang }. */
export function homeTab(s, x) {
  const all = { es: "Ver todo", en: "See all", event: "seeAll" };
  return [
    ...(x.pin ? [pinCard()] : []),
    ...(x.cont ? [hero(s, x.cont)] : [welcome()]),
    ...(x.shelf.length ? [head("sth", "Tu estante", "Your shelf", all),{ type: "SingleChildScrollView", key: "shelf", direction: "horizontal", children: [{ type: "Row", key: "shelfRow", gap: 12, children: x.shelf.map((b) => shelfItem(s, b)) }] }] : []),
    ...classics(s, x.lang),
  ];
}

/** Every mark and note of the books, newest book first; a tap opens the book at that paragraph. */
export function marksTab(s, list) {
  if (list.length === 0) return [{ type: "emptyState", key: "nomarks", icon: "bookmark", title: "Aún no hay marcadores", titleEn: "No bookmarks yet", text: "Marca una página o escribe una nota mientras lees y aparecerán aquí.", textEn: "Bookmark a page or write a note while you read and they will show up here." }];
  return list.map((m, i) => ({
    type: "ListTile", key: "mk" + i, title: m.text || m.title, titleEn: m.text || m.title, subtitle: m.title, subtitleEn: m.title,
    leading: pic("mki" + i, m.kind === "note" ? ICON.note : ICON.bookmark, 24, m.kind === "note" ? "Nota" : "Marcador", m.kind === "note" ? "Note" : "Bookmark"), onTap: { ui: BUSY(s.v | 0), event: "openMark", arg: m.key + "|" + (m.para | 0) },
  }));
}
