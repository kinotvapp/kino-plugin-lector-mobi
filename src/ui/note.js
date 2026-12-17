import { NOTE_CHARS } from "../constants.js";
import { pageOf } from "../book.js";
import { spanOf } from "./shared.js";

/** The note of the page on show: one box, Save and Delete. */
export function noteScreen(s, book, notes) {
  const { starts } = book;
  const page = pageOf(starts, s.p | 0);
  const [from, to] = spanOf(starts, page);
  const mine = notes.find((m) => m.p >= from && m.p < to);
  const pageNo = `Página ${page + 1} de ${starts.length}`;
  return {
    type: "Scaffold",
    onBack: "closeNote",
    appBar: {
      type: "AppBar", key: "barNote", mergeWithKinoBar: true, dense: true, title: "Nota", titleEn: "Note",
      leading: { type: "IconButton", key: "backNote", icon: "arrow_back", labelText: "Volver al libro", labelTextEn: "Back to the book", onPressed: "closeNote" },
    },
    body: {
      type: "SingleChildScrollView", key: "noteScroll",
      children: [{
        type: "Column", key: "noteCol", padding: 16, gap: 12,
        children: [
          { type: "text", key: "noteWhere", text: `${s.title || ""} · ${pageNo}`, textEn: `${s.title || ""} · Page ${page + 1} of ${starts.length}`, style: "caption", color: "muted" },
          { type: "TextField", key: "nt", labelText: "Tu nota", labelTextEn: "Your note", multiline: true, maxLength: NOTE_CHARS, value: mine ? mine.t : "" },
          { type: "button", key: "noteSave", label: "Guardar la nota", labelEn: "Save the note", variant: "primary", onTap: "noteSave" },
          ...(mine ? [{ type: "button", key: "noteDelete", label: "Borrar la nota", labelEn: "Delete the note", variant: "text", onTap: { event: "noteDel", arg: String(mine.p) } }] : []),
        ],
      }],
    },
  };
}
