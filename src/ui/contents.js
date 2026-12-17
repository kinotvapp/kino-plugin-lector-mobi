import { pageOf, chaptersOf } from "../book.js";
import { TOC_TABS, empty } from "./shared.js";

/** Contents, bookmarks, notes and search of the book on show. */
export function contents(s, book, paras, marks, notes) {
  const tab = TOC_TABS.includes(s.tocTab) ? s.tocTab : "chapters";
  const { starts } = book;
  const pageNo = (p) => `Página ${pageOf(starts, p) + 1} de ${starts.length}`;
  const pageNoEn = (p) => `Page ${pageOf(starts, p) + 1} of ${starts.length}`;
  const row = (key, title, p, onLongPress) => ({
    type: "ListTile", key, title, titleEn: title, subtitle: pageNo(p), subtitleEn: pageNoEn(p), dense: true,
    onTap: { event: "goP", arg: String(p) }, ...(onLongPress ? { onLongPress } : {}),
  });
  const hint = (key, es, en) => ({ type: "text", key, text: es, textEn: en, style: "caption", color: "muted", padding: 16 });
  let rows;
  if (tab === "chapters") {
    const ch = chaptersOf(paras);
    rows = ch.length ? ch.map((c, i) => row("ch" + i, c.t, c.p)) : [empty("noch", "list", "Este libro no marca capítulos", "This book marks no chapters", "Usa el deslizador o la búsqueda para moverte.", "Use the slider or the search to move around.")];
  } else if (tab === "marks") {
    rows = marks.length
      ? [hint("markHint", "Mantén pulsado un marcador para borrarlo.", "Press and hold a bookmark to delete it."), ...marks.map((m) => row("bm" + m.p, m.t || "Marcador", m.p, { event: "markDel", arg: String(m.p) }))]
      : [empty("nomark", "bookmark", "Sin marcadores", "No bookmarks", "Toca el marcador de la barra para guardar la página donde estás.", "Tap the bookmark in the bar to keep the page you are on.")];
  } else if (tab === "notes") {
    rows = notes.length
      ? [hint("noteHint", "Toca una nota para ir a su página. Mantén pulsada una para borrarla.", "Tap a note to go to its page. Press and hold one to delete it."), ...notes.map((m) => row("nt" + m.p, m.t, m.p, { event: "noteDel", arg: String(m.p) }))]
      : [empty("nonote", "edit", "Sin notas", "No notes", "Toca el lápiz de la barra para escribir una nota en la página donde estás.", "Tap the pencil in the bar to write a note on the page you are on.")];
  } else {
    const found = Array.isArray(s.found) ? s.found : null;
    rows = [
      {
        type: "Column", key: "findBox", padding: 16,
        children: [{
          type: "TextField", key: "fq", kind: "search", labelText: "Buscar en este libro", labelTextEn: "Search this book",
          hintText: "Una palabra o una frase", hintTextEn: "A word or a phrase", onSubmitted: "find",
          trailingIcon: "search", trailingLabel: "Buscar", trailingLabelEn: "Search", onTrailingTap: "find",
        }],
      },
      ...(found === null ? [] : found.length === 0
        ? [empty("nofind", "search", "No aparece", "Not found", "Prueba con otra palabra (mínimo tres letras).", "Try another word (at least three letters).")]
        : found.map((f, i) => row("f" + i, f.t, f.p))),
    ];
  }
  return {
    type: "Scaffold",
    onBack: "closeToc",
    appBar: {
      type: "AppBar", key: "barToc", mergeWithKinoBar: true, dense: true,
      leading: { type: "IconButton", key: "backToc", icon: "arrow_back", labelText: "Volver al libro", labelTextEn: "Back to the book", onPressed: "closeToc" },
      title: {
        type: "TabBar", key: "tocTabs", value: tab, onChanged: "tocTab", tabs: [
          { value: "chapters", label: "Capítulos", labelEn: "Chapters" },
          { value: "marks", label: "Marcadores", labelEn: "Bookmarks" },
          { value: "notes", label: "Notas", labelEn: "Notes" },
          { value: "find", label: "Buscar", labelEn: "Search" },
        ],
      },
    },
    body: { type: "SingleChildScrollView", key: "tocScroll", children: [{ type: "Column", key: "tocCol" + tab, children: rows }] },
  };
}
