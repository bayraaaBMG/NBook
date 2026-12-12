# NBook architecture

## Serving

`scripts/build.js` copies `public/` to `dist/` and `src/` to `dist/src/`. Vercel serves `dist/`
(`vercel.json`: `buildCommand`, `outputDirectory`) with `cleanUrls`, the security headers and the
`/__/auth` proxy; functions deploy from `api/`. Nothing outside `public/` and `src/` is published.
The E2E server (`tests/e2e/server.js`) serves the same layout directly from the sources.

## Service layer (swapping the backend)

Pages and feature scripts talk to the backend only through these globals. Each is set by a
provider module that the facade in `src/services/<name>.js` imports. Today every provider is
Firebase (`src/services/firebase/`). To use another backend, write a provider that sets the same
global with the same methods and change the one `import` line in the facade.

| Global | Facade | Methods |
|---|---|---|
| `NBookAuth` | `services/auth.js` | signUp, logIn, logOut, signInWithGoogle, isInAppBrowser, onAuthChange, getCurrentUser, getIdToken, sendVerification, resetPassword, mapError |
| `NBookStore` | `services/store.js` | listBooks, createBook, saveBookMeta, deleteBook, listChapters, saveChapter, getChapter, getBook, deleteChapterDoc, reorderChapters, saveVersion, listVersions, getVersion, deleteVersion, getNotesDoc, saveNotesDoc, saveImage, getImage, countImages, listImages, deleteImageDoc, listVsAssets, saveVsAsset, deleteVsAsset, listStoryboard, saveStoryboardCard, deleteStoryboardCard, reorderStoryboard |
| `NBookStorage` | `services/storage.js` | uploadImage, deleteImage, deleteBookImages |
| `NBookPub` | `services/publish.js` | publishBook, withdraw, unpublish, getPublic, getChapters, getChapter, getImage, listPublic, listByAuthor, getProfile, saveProfile, getReading, saveReading, isAdmin, listByStatus, setStatus, report, listReports, deleteReport, createOrder, listMyOrders, listAllOrders, setOrderStatus, adminUpdateOrder |
| `NBookCatalog` | `services/catalog.js` | listPublicBooks(limit) |

Other globals: `NBookDemoStore` (demo mode replaces `NBookStore`), `NBookAI` and `NBookTripo`
(clients for `/api`), `NBookSanitize`, `NBookIO`, `PubUI`, `TEMPLATES`.

Data shapes, ownership and validation are enforced server-side by `firebase/firestore.rules`;
a new provider must keep the same guarantees (owner-only user data, publishing states,
moderation fields writable only by admins).

## Editor load order

`public/editor.html` loads, in order: services, `shared/sanitize.js`, `export/book-io.js`,
`services/api/ai-client.js`, the demo store, `shared/book-templates.js`, then the feature
files in `src/editor/` and finally `src/editor/main.js`. Feature files contain only function
declarations; `main.js` holds the page state (`let chapters`, ...) and every top-level statement
in its original order. Classic scripts share one global scope, so a feature file can call
functions from any other one; nothing runs until `main.js`. The landing page
(`src/home`, `src/auth`) uses the same pattern.

## CSS

`src/styles/*.css` are the former `css/styles.css`, split at its section boundaries. Every page
links all of them in the same order (base → publishing), so the cascade is unchanged. Page-only
styles live next to the page script (`src/<feature>/<page>-page.css`) and load after them.
