// store service — sets window.NBookStore (books, chapters, versions, notes, images (database)).
// Provider: Firebase. To move to another backend, import a provider module that sets the same
// window.NBookStore API instead (see docs/architecture.md). Pages load this file, never the provider.
import './firebase/store.js';
