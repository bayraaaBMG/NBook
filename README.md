# NBook

A Mongolian book-writing platform: a paginated editor, cloud sync, a public library, publishing
and a reader. No front-end framework and no bundler: plain HTML, CSS and JS modules, a few Vercel
functions under `/api`, and Firebase (Auth + Firestore) behind a small service layer.

Production: https://nbook-topaz.vercel.app

## Folder structure

```
public/            Pages served at the site root (clean URLs: /editor → editor.html)
  index.html         landing page + sign-in            → src/home, src/auth
  editor.html        book editor                       → src/editor
  books.html         "My books" dashboard              → src/books
  library.html       public library (Open Library, Gutenberg, NBook shelf) → src/library
  visual-studio.html 3D visual studio (Tripo)          → src/visual-studio
  book.html          published book page               → src/publishing
  read.html          reader                            → src/reader
  author.html        author profile + own publications → src/publishing
  print.html         print calculator + print orders   → src/publishing
  admin.html         moderation + print orders (admins) → src/admin
  privacy.html, terms.html                             → src/legal
  favicon.svg
src/               Front-end code, served at /src
  services/          Backend layer. Pages only load the facades in this folder:
    auth.js            window.NBookAuth     (sign-in, sign-up, auth state)
    store.js           window.NBookStore    (books, chapters, versions, notes, images)
    storage.js         window.NBookStorage  (file uploads)
    publish.js         window.NBookPub      (publishing, profiles, moderation, print orders)
    catalog.js         window.NBookCatalog  (public NBook shelf, REST only)
    firebase/          Firebase provider: app.js (config + emulator switch) and one module per service
    demo/              demo-store.js: in-browser store for /editor?demo=1 (no account)
    api/               clients for our /api functions: ai-client.js (NBookAI), tripo-client.js (NBookTripo)
  shared/            sanitize.js (NBookSanitize), book-templates.js (TEMPLATES), footer-year.js
  styles/            Global CSS, split by area; every page links them in the same cascade order
  editor/            Editor, one file per feature (function declarations only) + main.js (state and
                     start-up, in original order) + editor-page.css
  home/, auth/       Landing page (landing.js, home-page.js, home-page.css) and sign-in UI (auth-ui.js)
  books/, library/, visual-studio/, reader/, admin/   One page script (+ page CSS) each
  publishing/        book, author and print pages + pub-ui.js (shared header/toast/cover helpers)
  export/            book-io.js (NBookIO): ZIP, DOCX, EPUB export/import, text checks
  legal/             privacy/terms page CSS
api/               Vercel serverless functions (CommonJS); api/_lib holds shared helpers
  ai/complete.js, tripo/{generate,status,upload}.js, cover.js, gutenberg-text.js
firebase/          firestore.rules, storage.rules (deployed by the owner: firebase deploy --only firestore:rules)
scripts/           build.js: dist/ = public/ + src/ (what Vercel serves; no transforms)
tests/             api.test.js (functions + rules, emulator), e2e/ (Playwright), smoke.js (production)
docs/              architecture.md: service contracts, load order, conventions
```

Root config stays at the root: `vercel.json`, `firebase.json`, `.firebaserc`, `package.json`,
`playwright.config.js`.

## Commands

| Command | What it does |
|---|---|
| `node scripts/build.js` | Builds `dist/` (Vercel runs this on deploy) |
| `npm run test:api` | API + Firestore rules tests on the Firebase emulator |
| `npm run test:e2e` | Playwright tests (desktop Chrome, Android, iOS WebKit) on the emulator |
| `npm run test:smoke` | Checks the live production site |

The emulator needs Java 21 on `PATH`. A push to `main` deploys to Vercel.

## Conventions

- File names: kebab-case (`book-io.js`, `editor-page.css`). Page scripts are `<page>-page.js`.
- JS: camelCase functions and variables, UPPER_CASE constants, `NBookX` for service globals.
- Pages never import the Firebase SDK; they use the `window.NBook*` services.
- More detail: [docs/architecture.md](docs/architecture.md).
