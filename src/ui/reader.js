import { HEADING } from "../constants.js";
import { pageOf, chaptersOf } from "../book.js";
import { SIZES, fontOf, spanOf } from "./shared.js";

/** The book on show: its page, the slider, the arrows, the text size, and the bar with the mark, the note, the book's menu and the contents. */
export function reader(s, book, marks, notes, paras = []) {
  const { pages, starts } = book;
  const last = pages.length - 1;
  const page = pageOf(starts, s.p | 0);
  const [from, to] = spanOf(starts, page);
  const marked = marks.some((m) => m.p >= from && m.p < to);
  const noted = notes.some((m) => m.p >= from && m.p < to);
  const blocks = pages[page].split("\n\n").map((p, i) =>
    p[0] === HEADING
      ? { type: "text", key: "para" + i, text: p.slice(1), textEn: p.slice(1), style: "h2" }
      : { type: "text", key: "para" + i, text: p, textEn: p, style: SIZES[fontOf(s)] });
  const chap = chaptersOf(paras).filter((c) => c.p <= from).pop();
  const head = chap ? `${s.title || "Libro"} · ${chap.t}` : s.title || "Libro";
  const headEn = chap ? `${s.title || "Book"} · ${chap.t}` : s.title || "Book";
  const pct = last > 0 ? Math.round((page / last) * 100) : 100;
  const btn = (key, icon, label, labelEn, onPressed, off) => ({ type: "IconButton", key, icon, labelText: label, labelTextEn: labelEn, onPressed, enabled: !off });
  return {
    type: "Scaffold",
    onBack: "lib",
    appBar: {
      type: "AppBar", key: "barRead", mergeWithKinoBar: true, dense: true,
      title: head, titleEn: headEn,
      leading: { type: "IconButton", key: "backRead", icon: "arrow_back", labelText: "Biblioteca", labelTextEn: "Library", onPressed: "lib" },
      actions: [
        { type: "IconButton", key: "mark", icon: "bookmark", selected: marked, labelText: marked ? "Quitar el marcador" : "Poner un marcador", labelTextEn: marked ? "Remove the bookmark" : "Add a bookmark", onPressed: "mark" },
        { type: "IconButton", key: "note", icon: "edit", selected: noted, labelText: noted ? "Editar la nota de esta página" : "Escribir una nota en esta página", labelTextEn: noted ? "Edit this page's note" : "Write a note on this page", onPressed: "noteOpen" },
        { type: "IconButton", key: "bookMenuBtn", icon: "more_vert", labelText: "Favorito y categoría", labelTextEn: "Favourite and category", onPressed: { event: "bookMenu", arg: s.key } },
        { type: "IconButton", key: "toc", icon: "list", labelText: "Contenido, marcadores, notas y búsqueda", labelTextEn: "Contents, bookmarks, notes and search", onPressed: "toc" },
      ],
    },
    body: {
      type: "Column", key: "readBody", fill: true, onSwipeLeft: { event: "nav", arg: "next" }, onSwipeRight: { event: "nav", arg: "prev" },
      children: [
        {
          type: "SingleChildScrollView", key: "text" + page, flex: 1, zoom: true,
          children: [{ type: "Column", key: "blocks", gap: 12, padding: { compact: 16, medium: 24, expanded: 32 }, children: blocks }],
        },
        {
          type: "Column", key: "controls", padding: 12, gap: 4,
          children: [
            ...(last > 0 ? [{
              type: "Slider", key: "jump", min: 0, max: last, step: 1, value: page, onChanged: "jump",
              labelText: `Página ${page + 1} de ${pages.length} · ${pct} %`, labelTextEn: `Page ${page + 1} of ${pages.length} · ${pct} %`,
            }] : []),
            {
              type: "Row", key: "steps", mainAxisAlignment: "center", gap: 16,
              children: [
                btn("fontDown", "remove", "Letra más pequeña", "Smaller text", { event: "font", arg: "-1" }, fontOf(s) === 0),
                btn("prev", "arrow_back", "Página anterior", "Previous page", { event: "nav", arg: "prev" }, page === 0),
                btn("next", "arrow_forward", "Página siguiente", "Next page", { event: "nav", arg: "next" }, page === last),
                btn("fontUp", "add", "Letra más grande", "Larger text", { event: "font", arg: "1" }, fontOf(s) === SIZES.length - 1),
              ],
            },
          ],
        },
      ],
    },
  };
}
