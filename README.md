# Lector de libros / Book reader

A Kino plugin that reads DRM-free `.mobi` and `.epub` books inside Kino, with a night-library look. It is also the reference
example of a plugin built on Kino's screen components: read its source (`src/`) to see how each piece is done.

## What it does

- **Library (the home):** *Seguir leyendo* (the book you left, on its page), *Tu estante* (your books, with covers and progress)
  and *Clásicos por género* (Spanish-language classics from Project Gutenberg, by genre).
- **Bottom bar:** Biblioteca · Explorar · Marcadores. Explorar holds the search: Project Gutenberg's whole catalogue (by title
  or author, filter by language, "more books"), archive.org (EPUB and Kindle files that are free to download) and your files.
- **Home-screen card:** the plugin offers to pin its card to Kino's home screen.
- **Read:** pages that follow the text size (A− / A+), a slider with "Page N of M", swipe to turn the page (Kino 0.9.82 and
  later), covers. The header shows the book and the current chapter.
- **Contents:** chapters from the book's headings, search inside the book, bookmarks, and a note on any page.
- **My library:** every book you open stays, on the page you left it. Favourites, categories (up to six), filters, progress.
  Only the downloaded text is dropped when space runs short; notes, bookmarks and the place stay.
- **Big books:** an EPUB over 3 MB is read by parts (only its text, no pictures), a Kindle file is cut before its pictures, and
  opening a book is done in short steps with a progress notice, so a slow phone never runs out of time.

Hosts: `www.gutenberg.org`, `gutendex.com`, `archive.org` and `*.archive.org`. Nothing else is contacted.

## How it is built (for plugin authors)

| Piece | Where (in `src/`) | Kino feature it shows |
| --- | --- | --- |
| Home, bottom bar, close and back | `ui/home.js`, `ui/library.js`, `ui/contents.js` | `Scaffold`, `AppBar` with `mergeWithKinoBar`, `TabBar`, `onBack` |
| Lists and shelves with covers | `ui/shared.js` (`tile`, `cover`), `ui/home.js` | `ListTile`, `Image` with a `fallback`, `data:` covers |
| Loading veil with no wait | `ui/shared.js` (`BUSY`, `skeleton`) | `ui` operations on a press, `Skeleton` |
| Page turn, slider, text size, chapter header | `ui/reader.js`, `book.js` | `Slider`, `IconButton`, `onSwipeLeft` / `onSwipeRight` |
| Book menu, category menu | `ui/menus.js` | the `menu` answer |
| Note box | `ui/note.js` | multiline `TextField` |
| Filters | `ui/library.js` (`mineTab`) | `Chips` |
| Classics by genre, continue reading | `home-data.js` | Gutendex queries, derived from the library |
| Work that outlasts one call | `library.js` (`prepare`), `sources.js` (`downloadPieces`, `downloadEpubParts`) | `every` timer, resumable steps, `Range` requests |
| A library that outgrows 16 MB | `library.js` (`touchLibrary`, `writeParas`) | `storageLarge`, values of at most 2 MB, an eviction rule |
| MOBI, EPUB, zip and inflate | `book.js`, `codec.js` | plain JavaScript, no dependencies |

## Development

The source lives in `src/` (entry `src/plugin.js`); `plugin.js` at the root is generated, so edit `src/` and rebuild.

- `npm run build` bundles `src/` into `plugin.js` (esbuild).
- `npm test` runs the tests in `test/` (Node).
- `npm run validate` builds, then checks the plugin with the Kit (`node sdk/validate.mjs .`).

Plugin API 35; swipe and the cover pictures held in the book arrive with Kino 0.9.82.
