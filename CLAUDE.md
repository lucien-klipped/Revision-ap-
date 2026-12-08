# PaperPad — Claude Code brief

> Put this file in the root of the PaperPad project (next to `index.html`). Claude Code reads `CLAUDE.md` automatically. To start, open the folder in Claude Code and say: **"Read CLAUDE.md and work through the Next tasks section."**

---

## 1. What this is

**PaperPad** is a web app (installed to the iPad home screen) for a GCSE student to **import unlimited past-paper PDFs, write on them with Apple Pencil, and export the completed paper** to send for marking. Think Notability, focused on exam practice: no note limits, no accounts, pages always on white paper.

Primary device: **iPad + Apple Pencil, Safari, added to the home screen** (standalone display mode). Must also work in desktop Chrome/Safari with a mouse for testing.

The papers are mostly **AQA and Edexcel GCSE PDFs**: question papers, inserts and mark schemes. AQA PDFs are **copy-protected (owner-password encrypted)**. PDF.js opens them fine; never try to modify or decrypt the original file.

---

## 2. Current state (working prototype)

```
PaperPad/
  index.html            all UI, CSS and JS (single file, ~700 lines)
  sw.js                 service worker: offline cache (stale-while-revalidate)
  manifest.webmanifest  PWA manifest (standalone)
  icon-180.png / icon-192.png / icon-512.png
  CLAUDE.md             this file
```

**Libraries (CDN, pinned):**
- PDF.js `3.11.174` — `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js` (+ `pdf.worker.min.js`)
- jsPDF `2.5.1` — `https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js`

No build step, no framework, no package.json. Keep it that way unless a task below says otherwise.

### Features that work (verified in desktop Chromium with real AQA PDFs)
| Area | Status |
|---|---|
| Library: multi-file import, drag & drop, thumbnails, search, subject chips (auto-guessed from file name), rename/subject, "Start again" copy, delete with confirm | ✅ |
| Viewer: continuous scroll, lazy rendering via IntersectionObserver, zoom buttons, ctrl+wheel and two-finger pinch zoom | ✅ |
| Ink: pen (4 colours, 3 sizes, pressure), highlighter (multiply blend), stroke eraser, undo/redo (buttons + Cmd/Ctrl+Z) | ✅ |
| Scribble-to-erase (zigzag over existing ink deletes it; handwriting doesn't) | ✅ (mouse-tested) |
| Autosave to IndexedDB (debounced 700 ms, flush on hide/pagehide) | ✅ |
| Split view: open insert/mark scheme read-only beside the paper | ✅ |
| Exam timer with 10-minute warning; Finish check lists pages with "[n marks]" text and no ink | ✅ |
| Export: each page rendered to a 1240 px JPEG with ink on top → jsPDF → share sheet / download | ✅ |
| Extra blank lined pages appended at the end | ✅ |

### NOT yet verified on a real iPad + Apple Pencil (highest priority — see §5)
- Pencil drawing without the page scrolling (relies on `touchstart` + `touch.touchType === 'stylus'` → `preventDefault()`).
- Palm rejection, pressure feel, latency.
- Pinch zoom not triggering Safari's page zoom (`gesturestart` prevented, `user-scalable=no`).
- Share sheet export from standalone mode.
- Storage persistence in home-screen mode.

---

## 3. Architecture (read before editing)

All code is in one `<script>` block inside a `{ }` scope in `index.html`.

**Storage — IndexedDB `paperpad` v1:**
| Store | Key | Value |
|---|---|---|
| `papers` | `id` (keyPath) | `{id, fileId, title, subject, pages, blank, inked:[pageIdx], added, opened, thumb(dataURL)}` |
| `files` | `fileId` | original PDF `ArrayBuffer` (shared by "Start again" copies) |
| `ink` | `"<paperId>:<pageIdx>"` | array of strokes |

**Stroke format:** `{t:'p'|'h', c:'#hex', w:<width as fraction of page width>, p:[x,y,pressure, x,y,pressure, …]}` with x/y **normalised 0–1** to the page, so ink is resolution- and zoom-independent.

**Key pieces:**
- `class DocView` — renders one PDF into a scroll container: page DOM, lazy `paint()` queue, canvas size cap (≈12 MP per canvas for iOS limits), zoom (`setZoom` keeps the pinch point anchored), pencil input (`down/move/up/erase`), gestures (`bindGestures`). Used twice: the editable paper and the read-only side pane.
- `penSegs()` / `hlStroke()` / `paintStrokes()` — stroke rendering (quadratic midpoint smoothing, per-segment pressure width).
- `scratchTargets()` + `sweeps()` — scribble-to-erase detection: ≥3 direction reversals on the dominant axis, path length ≥ 3× extent, mean sweep ≥ 50% of extent, < 2.5 s, and it must cover existing ink (≥35% of a stroke's points inside the scratch box).
- Undo/redo: actions `{pg, added:[stroke], removed:[stroke]}`; `DocView.apply(action, undo)`.
- `window.__pp` exposes `view`, settings and `scratchTargets` for tests.

**Rules to keep:**
- Pages are **always rendered on white**; never invert PDF content in dark mode.
- Never modify the original PDF bytes. Export always re-renders pages as images + ink.
- Values from files (titles, file names) go through `esc()` or `textContent` — never raw `innerHTML`.
- No `alert/confirm/prompt` — use the existing `modal()` / `ask()` helpers.
- Keep it working offline after first load; add any new CDN file to `ASSETS` in `sw.js` and **bump `CACHE`** (`paperpad-v2`, …) whenever files change, or iPads keep the old version.

---

## 4. How to run and test

```bash
cd PaperPad
python3 -m http.server 8765        # then open http://localhost:8765
```
- Service worker only registers on **https**, so offline behaviour is tested on the deployed site.
- Use Playwright (already a common dev tool) for smoke tests: import PDFs with `setInputFiles('#fileIn', …)`, open a card, draw with `page.mouse`, assert `__pp.view.ink[n].length`. Add these as `tests/smoke.spec.js` (see task 2).
- For iPad testing, deploy (below) and open on the device; use Safari Web Inspector from a Mac (Settings → Safari → Advanced → Web Inspector) for console errors.

**Deploy:** GitHub Pages (Settings → Pages → Deploy from branch → `main` / root). On the iPad: open the URL in Safari → Share → **Add to Home Screen**.

---

## 5. Next tasks (do in order; commit after each)

### Task 1 — iPad + Pencil hardening (most important)
1. Verify on device (or reason carefully about Safari behaviour) that the Pencil never scrolls the page and never triggers text selection, callouts or the magnifier. Add `-webkit-touch-callout:none` on pages; keep `user-select:none`.
2. Make sure a stroke that starts on one page and crosses onto the next stays on the first page (pointer capture) and isn't lost.
3. Add a **finger long-press** fallback guard: with finger drawing off, a resting palm must never create ink.
4. Handle `pointercancel` from iOS gracefully (currently commits the stroke — keep that).
5. Check memory on a 40-page paper at 300% zoom: canvases off-screen must be released (`release()`), no crash.

### Task 2 — Tests
1. Create `tests/smoke.spec.js` (Playwright) covering: import 3 PDFs, open, draw 2 strokes, scratch-out erases 1, undo restores, zoom, Finish check opens, export produces a PDF blob, reload page → ink still there.
2. Unit-test `scratchTargets` with synthetic strokes: zigzag over ink → erases; straight line, "mmm", "www", "eee", a circle, a tick → do **not** erase; zigzag over empty space → does not erase (kept as ink).

### Task 3 — Lasso select
Lasso tool: draw a loop, select strokes whose points are mostly inside, then move (drag), delete, or recolour them. One undo step per operation. Toolbar button between eraser and colours.

### Task 4 — Paper sets
Group a question paper + insert + mark scheme into a **set** (`sets` store: `{id, name, paperIds}`). In the library, a set shows as one stacked card. Opening it opens the question paper; the split-view button then defaults to the set's insert/mark scheme. Auto-suggest sets on import when file names share a year/session/paper code (e.g. `…P1_J24` + `…P1_INS_J24`).

### Task 5 — Text box tool
Tap to place a typed text box on a page (for typed answers or labels). Store as `{t:'x', x, y, text, size}` in the same page array; render in `paintStrokes` and export; draggable; editable on tap.

### Task 6 — Backup and restore
Settings → **Export library backup** (zip or single JSON with base64 PDFs + ink) and **Import backup**, so moving to a new iPad or clearing Safari data doesn't lose work. Show storage used (already estimated in Settings).

### Task 7 — Polish
- Page jump: a thumbnail sidebar or "Go to page" field.
- Bookmark/flag pages ("come back to this question") with a list in the toolbar.
- Remember the last zoom and scroll position per paper.
- Eraser size option and a "pixel" (partial) eraser mode.
- A short first-run hint: "Pencil writes · finger scrolls · scribble to erase".

---

## 6. Acceptance criteria (the app is "done" for v1 when…)
1. 50 PDFs can be imported at once on the iPad and all appear with thumbnails.
2. An encrypted AQA paper opens, takes Pencil ink at every zoom level, and ink stays aligned.
3. The Pencil never scrolls; one finger scrolls; two fingers pinch-zoom.
4. Scratching out a word erases it; writing "mmm", "www", "eee" never erases; undo restores.
5. Closing the app mid-paper and reopening shows all ink.
6. Export produces a PDF that opens correctly on a Mac/PC, with original pages + ink.
7. Insert or mark scheme opens side by side.
8. Works offline after the first load from the home screen.
9. All tests in `tests/` pass.

## 7. Working style
- Small, focused commits; describe what changed and how it was tested.
- Keep the single-file structure unless it passes ~1,500 lines; if splitting, use plain ES modules (`<script type="module">`), still no build step.
- Don't add frameworks or npm runtime dependencies. Dev-only test tooling (Playwright) is fine.
- When unsure about iPad Safari behaviour, prefer the approach that fails safe (no lost ink, no accidental erasing).
