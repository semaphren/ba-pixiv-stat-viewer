# Blue Archive Pixiv Statistics Viewer

A static Characters directory and Pixiv statistics viewer. White/black wiki layout, responsive sidebar, Korean/Japanese/English strings, character and costume profiles, exact-duration metrics and independent time-series controls.

The entry URL opens Home; `#/characters` and `#/rankings` open the existing tools. Edit `data/site.json` for the contact, website update date, source links and update-history keys. Keep the update date distinct from the dataset coverage date. Home copy and history text are translated through `locales/ui.csv`.

Before the first public launch, keep `updated` null and `updates` empty. Record public release changes after launch only; local development edits do not create history entries or advance the displayed update date. Introductory copy does not embed a fixed snapshot date.

## Editing document pages

The sidebar has Statistics, Analysis reports, and Data and methodology groups. Only implemented tools are listed. The example report is `content/reports/example.md` (`#/reports/example`); it intentionally has no body. Methodology documents have not been populated.

Edit each document in its own Markdown file and refresh the browser. To add a page, create `content/reports/SLUG.md` or `content/methods/SLUG.md` and register it in `content/pages.json` with a unique ID, section (`reports`/`methods`), slug, title/description CSV keys, source and authored language. Add the menu translations to `locales/ui.csv` (the parent workspace maintains them in `src/viewer/characters_ui_strings.csv`). Document prose stays in its authored language.

Markdown supports headings, lists, links, code blocks, images and tables. Use paths relative to the Markdown file for figure assets; use `#/...` for application links. Inline math is `$A_i=N_i/B$`. Display math is:

```text
$$
E = \frac{1}{\sum_i p_i^2}
$$
```

Only TeX math expressions are supported; full `.tex` documents and BibTeX are not compiled. Raw HTML is escaped. Pinned Marked/KaTeX assets, licenses and required WOFF2 fonts are stored under `assets/vendor/` and loaded on demand without a CDN. The local source-acquisition manifest is excluded from the publication set.

## Local preview

From the parent workspace, run `src\viewer\preview_viewer.bat`, then open `http://127.0.0.1:8766/index.html`. Keep the server running; Ctrl+C stops it. Direct `file://` loading is unsupported.

For a standalone download, serve this folder over HTTP with a static server. No Node build, database server, Pixiv account or browser extension is required. Current browsers with Web Workers and `DecompressionStream` are required.

## Data boundary

`data/characters/manifest.json` declares the current scope, schema, sizes and SHA-256 hashes. The catalog and two gzip streams contain allowlisted metadata, shared second-resolution event times and sparse character links. No raw artwork records, private database paths, cookies, prompts or review notes are published. Source links exist for appearance evidence and first artworks.

The upstream workspace owns collection, corrections and explicit migration. Its `src/viewer/export_characters.bat` updates the website snapshot and localization CSV after validation. Editing the report or running local analysis does not migrate data automatically.

Desktop profiles place the memorial beside profile facts; mobile stacks these cards. Birthday/costume-release marker toggles are independent of aggregation dates. Time series include moving sums and means, with independent all/safe/adult line toggles outside the plot. Count axes use integer ticks; pointer lines follow actual SVG screen coordinates. Summary distributions are descending rank-value curves.

Costume posts require explicit matching tags; missing or ambiguous qualifiers are not inferred. Shiroko/Kuroko values apply the adopted manual/quarter/rating correction and can differ from raw tag counts. Full-window metrics are unavailable when coverage is insufficient. First-publication windows are independent of summary date selection. Kei defaults to the current form; its past-form option has a closed observation interval. Form boundaries constrain means and full-window eligibility.

## Localization and assets

`locales/ui.csv` has columns `STRING_KEY,ko,ja,en`. Names, schools, clubs, costume labels and interface text use stable keys; tags and source titles retain their spelling. Unverified localized proper names fall back to an existing source-language name.

Public images are WebP. Local originals under `assets/memorial/original/` are ignored and must not be deployed. Missing NPC memorials use their portrait.

## Hosting

Target: Cloudflare Pages with Git integration. The entry point is `index.html`, build command is unnecessary, and output is the repository root. Hash routes work without a server router. No GitHub push or deployment is implied by local export.

The repository boundary is this folder, not the parent analysis workspace.
`.gitignore` defaults to excluding new paths and allows the current application
modules, processed snapshots, locale CSVs, public Markdown, converted WebP image
families and bundled document-rendering dependencies (including licenses/fonts).
It excludes memorial originals, asset acquisition manifests/catalogs, legacy
viewers and datasets, popularity images, local tests and development artifacts.
When adding a new runtime module, directory or snapshot filename, update this allowlist
and check that all referenced resources remain included. Ignoring a path does
not remove a file that is already tracked in Git; inspect the index before the
first upload. Keep original files locally rather than deleting them.

Detailed source provenance, validation and performance measurements remain in the upstream workspace.
