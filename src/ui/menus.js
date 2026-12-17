import { libraryMap } from "../library.js";

/** A new category: one box, then it is given to the book. */
export function categoryScreen(s) {
  return {
    type: "Scaffold",
    onBack: "catBack",
    appBar: {
      type: "AppBar", key: "barCat", mergeWithKinoBar: true, dense: true, title: "Nueva categoría", titleEn: "New category",
      leading: { type: "IconButton", key: "backCat", icon: "arrow_back", labelText: "Volver", labelTextEn: "Back", onPressed: "catBack" },
    },
    body: {
      type: "Column", key: "catCol", padding: 16, gap: 12,
      children: [
        { type: "TextField", key: "cn", labelText: "Nombre de la categoría", labelTextEn: "Category name", maxLength: 24, onSubmitted: "catSave" },
        { type: "button", key: "catSave", label: "Guardar y usar", labelEn: "Save and use", variant: "primary", onTap: "catSave" },
      ],
    },
  };
}

/** The menu of a book: favourite, category, the saved text, delete. */
export async function bookMenu(s, key) {
  const m = (await libraryMap())[key];
  const items = [];
  if (m) {
    items.push({ label: m.fav ? "Quitar de favoritos" : "Marcar como favorito", labelEn: m.fav ? "Remove from favourites" : "Make favourite", icon: "star", onTap: { event: "favToggle", arg: key } });
    items.push({ label: m.cat ? `Categoría: ${m.cat}` : "Poner categoría", labelEn: m.cat ? `Category: ${m.cat}` : "Set a category", icon: "list", onTap: { event: "catMenu", arg: key } });
    if (m.cached) items.push({ label: "Quitar el texto descargado", labelEn: "Remove the downloaded text", icon: "download", onTap: { event: "textDrop", arg: key } });
    items.push({ label: "Borrar de mi biblioteca", labelEn: "Delete from my library", icon: "delete", onTap: { event: "askDrop", arg: key } });
  }
  return items.length ? { state: s, menu: { title: m.title.slice(0, 40), items } } : null;
}
