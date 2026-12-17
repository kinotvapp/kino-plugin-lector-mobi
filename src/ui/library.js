import { MAX_CATS } from "../constants.js";
import { LANGS } from "../sources.js";
import { NAVS, EXPLORE_TABS, hasFiles, BUSY, tile, skeleton, empty } from "./shared.js";
import { homeTab, marksTab, pic } from "./home.js";
import * as ICON from "../icons.js";

export function gutenbergTab(s) {
  const v = s.v | 0;
  const g = s.gb || { q: "", lang: "es", items: null, more: false };
  const search = {
    type: "Column", key: "gbBox", padding: 16, gap: 8,
    children: [
      {
        type: "TextField", key: "gq", kind: "search", labelText: "Buscar en Project Gutenberg", labelTextEn: "Search Project Gutenberg",
        hintText: "Título o autor", hintTextEn: "Title or author", value: g.q || "",
        onSubmitted: { ui: BUSY(v), event: "gbSearch" }, trailingIcon: "search", trailingLabel: "Buscar", trailingLabelEn: "Search", onTrailingTap: { ui: BUSY(v), event: "gbSearch" },
      },
      {
        type: "Chips", key: "gl", value: g.lang || "es", onChanged: { ui: BUSY(v), event: "gbLang" },
        options: [{ value: "es", label: "Español", labelEn: "Spanish" }, { value: "en", label: "Inglés", labelEn: "English" }, { value: "all", label: "Todos", labelEn: "All" }],
      },
    ],
  };
  if (g.items === null) return [search, empty("gbhint", "search", "Buscando libros…", "Finding books…", "El catálogo de Project Gutenberg tiene más de 70 000 libros libres.", "Project Gutenberg has over 70,000 free books.")];
  if (g.items.length === 0) return [search, empty("gbnone", "search", "Sin resultados", "No results", "Prueba con otra palabra o con «Todos» los idiomas.", "Try another word or «All» languages.")];
  return [
    search,
    ...g.items.map((b) => tile(s, "gb:" + b.id, b.title, [b.author, LANGS[b.lang] || b.lang].filter(Boolean).join(" · "))),
    ...(g.more ? [{ type: "Column", key: "gbMore", padding: 16, children: [{ type: "button", key: "gbMoreBtn", label: "Más libros", labelEn: "More books", variant: "secondary", onTap: { ui: BUSY(v), event: "gbMore" } }] }] : []),
  ];
}

export function archiveTab(s) {
  const v = s.v | 0;
  const results = Array.isArray(s.results) ? s.results : null;
  return [
    {
      type: "Column", key: "searchBox", padding: 16,
      children: [{
        type: "TextField", key: "q", kind: "search", labelText: "Buscar en archive.org", labelTextEn: "Search archive.org",
        hintText: "Título o autor", hintTextEn: "Title or author", onSubmitted: { ui: BUSY(v), event: "search" },
        trailingIcon: "search", trailingLabel: "Buscar", trailingLabelEn: "Search", onTrailingTap: { ui: BUSY(v), event: "search" },
      }],
    },
    ...(results === null
      ? [empty("hint", "search", "Busca un libro", "Find a book", "Solo salen los que tienen EPUB o Kindle.", "Only books with an EPUB or Kindle file show up.")]
      : results.length === 0
        ? [empty("none", "search", "Sin resultados", "No results", "Prueba con otra palabra.", "Try another word.")]
        : results.map((r) => tile(s, "ia:" + r.id, r.title, r.author))),
  ];
}

/** Files on this device: pick books with Kino's picker, list them, a tap reads one. Nothing is uploaded; the book stays where it is. */
export function filesTab(s) {
  const list = Array.isArray(s.fileList) ? s.fileList : [];
  const pick = {
    type: "Column", key: "pickBox", padding: 16, gap: 8,
    children: [
      { type: "button", key: "pickBtn", label: "Elegir libros de este aparato", labelEn: "Pick books from this device", variant: "primary", onTap: "pickBook" },
      { type: "text", key: "pickHint", text: "Libros .epub y .mobi que ya tienes en tu aparato. No se sube nada: se leen desde donde están.", textEn: "Books (.epub, .mobi) you already have on your device. Nothing is uploaded: they are read where they are.", style: "caption", color: "muted" },
    ],
  };
  if (list.length === 0) return [pick, empty("nofiles", "bookmark", "Aún no has elegido ningún libro", "No book picked yet", "Toca el botón de arriba y elige uno o varios.", "Tap the button above and pick one or several.")];
  return [pick, ...list.map((f) => tile(s, "lf:" + f.id, f.name.replace(/\.[A-Za-z0-9]{2,5}$/, ""), `${(f.size / 1e6).toFixed(1)} MB · ${f.name.slice(f.name.lastIndexOf(".") + 1).toUpperCase()}`, "fileMenu"))];
}

/** My library: a filter (all, favourites, or one category) over the books the person has opened. */
export function mineTab(s, mine) {
  const used = [...new Set(mine.map((m) => m.cat).filter(Boolean))].slice(0, MAX_CATS);
  const filter = s.filter === "fav" || used.includes(s.filter) ? s.filter : "all";
  const shown = mine.filter((m) => (filter === "all" ? true : filter === "fav" ? m.fav : m.cat === filter));
  const chips = {
    type: "Column", key: "mineBox", padding: 16,
    children: [{
      type: "Chips", key: "lf", value: filter, onChanged: "libFilter",
      options: [{ value: "all", label: `Todos (${mine.length})`, labelEn: `All (${mine.length})` }, { value: "fav", label: "Favoritos", labelEn: "Favourites" }, ...used.map((c) => ({ value: c, label: c }))],
    }],
  };
  if (mine.length === 0) return [empty("nomine", "bookmark", "Tu biblioteca está vacía", "Your library is empty", "Los libros que abras quedan aquí, en la página donde los dejaste. Mantén pulsado uno para marcarlo como favorito, ponerle categoría o borrarlo.", "Books you open stay here, on the page you left them. Press and hold one to make it a favourite, give it a category or delete it.")];
  return [
    chips,
    ...(shown.length === 0 ? [empty("nofilter", "search", "Ningún libro aquí", "No book here", "Cambia el filtro o marca algún libro.", "Change the filter or mark a book.")] : []),
    ...shown.map((m) => {
      const pct = m.n > 1 ? Math.round(((s.places && s.places[m.key]) || 0) / (m.n - 1) * 100) : 0;
      const bits = [m.fav ? "★" : "", m.cat, `${pct} %`, m.key.startsWith("gb:") ? "Gutenberg" : "archive.org"].filter(Boolean);
      return tile(s, m.key, m.title, bits.join(" · "), true);
    }),
  ];
}

const SCALE = [0, 4, 8, 12, 16, 24, 32, 48];
const onScale = (n) => SCALE.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

/** The phone's own header (immersive Scaffold): a top spacer past the status bar, the section's name and the search button; the right end stays free for Kino's Close. */
function immersiveHeader(x, nav, all, names) {
  return {
    type: "Column", key: "ihead", children: [
      { type: "SizedBox", key: "itop", height: onScale((x.top | 0) + 8) },
      {
        type: "Row", key: "irow", crossAxisAlignment: "center", padding: { start: 16, end: 16, bottom: 8 }, gap: 8, children: [
          ...(all ? [{ type: "IconButton", key: "backAll", icon: "arrow_back", labelText: "Biblioteca", labelTextEn: "Library", onPressed: { event: "nav", arg: "biblioteca" } }] : []),
          { type: "Text", key: "ititle", text: names[nav][0], textEn: names[nav][1], style: "h2", bold: true, flex: 1 },
          ...(nav === "biblioteca" && !all ? [{
            type: "Column", key: "searchBtn", width: 40, height: 40, borderRadius: "full", background: "surfaceVariant", crossAxisAlignment: "center", mainAxisAlignment: "center",
            onTap: { event: "nav", arg: "explorar" }, children: [pic("searchImg", ICON.search, 16, "Buscar", "Search")],
          }] : []),
          // with the row's end padding, 80 dp kept free at the top end for Kino's floating Close (about 56 dp wide)
          { type: "SizedBox", key: "iclose", width: 64 },
        ],
      },
    ],
  };
}

/** The three sections: [x] = { cont, shelf, marks, pin, lang, tv }. Biblioteca is the home (or, with tab "mine", the whole list); Explorar is the catalogues. */
export function library(s, mine, x = {}) {
  const nav = NAVS.includes(s.nav) ? s.nav : "biblioteca";
  const all = nav === "biblioteca" && s.tab === "mine";
  const tab = EXPLORE_TABS.includes(s.tab) ? s.tab : "gutenberg";
  const home = { cont: null, shelf: [], pin: false, lang: "es", ...x };
  const rows = nav === "explorar"
    ? [{
      type: "TabBar", key: "tabs", value: tab, onChanged: "tab", tabs: [
        { value: "gutenberg", label: "Gutenberg", labelEn: "Gutenberg" },
        { value: "archive", label: "archive.org", labelEn: "archive.org" },
        ...(hasFiles() ? [{ value: "files", label: "Mis archivos", labelEn: "My files" }] : []),
      ],
    }, ...(tab === "gutenberg" ? gutenbergTab(s) : tab === "archive" ? archiveTab(s) : filesTab(s))]
    : nav === "marcadores" ? marksTab(s, x.marks || []) : all ? mineTab(s, mine) : homeTab(s, home);
  const v = s.v | 0;
  const notes = [];
  if (s.error) {
    notes.push({
      type: "MaterialBanner", key: "err", role: "error", text: s.error, textEn: s.error,
    });
  }
  if (s.prep) {
    const text = s.prep.text || `Preparando «${s.prep.title}»… ${s.prep.pct | 0} %`;
    notes.push({ type: "MaterialBanner", key: "prep", role: "info", text, textEn: text, action: { label: "Cancelar", labelEn: "Cancel", onTap: "cancel" } });
  }
  const drop = s.askDrop && mine.find((m) => m.key === s.askDrop);
  if (drop) {
    notes.push({
      type: "MaterialBanner", key: "drop", role: "warning", text: `¿Borrar «${drop.title}» de tu biblioteca, con sus notas y marcadores?`, textEn: `Delete «${drop.title}» from your library, with its notes and bookmarks?`,
      action: { label: "Borrar", labelEn: "Delete", onTap: { event: "dropYes", arg: drop.key } },
    });
  }
  const items = [
    { key: "biblioteca", img: "navShelf", label: "Biblioteca", labelEn: "Library" },
    { key: "explorar", img: "navCompass", label: "Explorar", labelEn: "Explore" },
    { key: "marcadores", img: "navBookmark", label: "Marcadores", labelEn: "Bookmarks" },
  ];
  const names = { biblioteca: ["Biblioteca", "Library"], explorar: ["Explorar", "Explore"], marcadores: ["Marcadores", "Bookmarks"] };
  const scroll = {
    type: "SingleChildScrollView", key: "libScroll",
    // no Column of its own: the phone's bar wraps the screen in one more level and the tree stays within 10
    children: [...(x.immersive ? [immersiveHeader(x, nav, all, names)] : []), ...notes, skeleton(v), { type: "Column", key: "content" + v, ...(nav === "biblioteca" && !all ? { padding: 16, gap: 12 } : {}), children: rows }],
  };
  // the phone's own bottom bar (a NavigationBar only takes Kino's icons): the design's pictures, gold when selected
  const navBar = {
    type: "Column", key: "navBar", children: [
      { type: "Divider", key: "navLine" },
      {
        type: "Row", key: "navRow", padding: { top: 8, bottom: 16 }, children: items.map((i) => ({
          type: "Column", key: "nb-" + i.key, flex: 1, gap: 4, crossAxisAlignment: "center", onTap: { event: "nav", arg: i.key },
          children: [
            pic("nbi-" + i.key, ICON[i.img + (i.key === nav ? "On" : "Off")], 24, i.label, i.labelEn),
            { type: "Text", key: "nbt-" + i.key, text: i.label, textEn: i.labelEn, style: "caption", bold: i.key === nav, color: i.key === nav ? "primary" : "muted" },
          ],
        })),
      },
      // clears Android's gesture bar when drawn edge to edge
      ...(x.immersive && x.bottom > 0 ? [{ type: "SizedBox", key: "navInset", height: SCALE.find((n) => n >= x.bottom) ?? SCALE.at(-1) }] : []),
    ],
  };
  return {
    type: "Scaffold",
    every: s.prep ? { ms: 400, event: "prep" } : undefined,
    ...(x.immersive ? { immersive: true } : { appBar: {
      type: "AppBar", key: "barLib", mergeWithKinoBar: true, dense: true, divider: false,
      leading: all
        ? { type: "IconButton", key: "backAll", icon: "arrow_back", labelText: "Biblioteca", labelTextEn: "Library", onPressed: { event: "nav", arg: "biblioteca" } }
        : { type: "IconButton", key: "closeLib", icon: "close", labelText: "Cerrar", labelTextEn: "Close", onPressed: { close: true } },
      // the TV has no bottom bar: the sections are tabs on top
      title: x.tv
        ? { type: "TabBar", key: "navTabs", value: nav, onChanged: "nav", tabs: items.map((i) => ({ value: i.key, label: i.label, labelEn: i.labelEn })) }
        : names[nav][0],
      ...(x.tv ? {} : { titleEn: names[nav][1] }),
      ...(nav === "biblioteca" && !all && !x.tv ? { actions: [{ type: "IconButton", key: "searchBtn", icon: "search", labelText: "Buscar", labelTextEn: "Search", onPressed: { event: "nav", arg: "explorar" } }] } : {}),
    } }),
    body: x.tv ? scroll : { type: "Column", key: "libRoot", children: [{ ...scroll, flex: 1 }, navBar] },
  };
}
