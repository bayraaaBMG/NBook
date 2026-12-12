// catalog service — sets window.NBookCatalog (public "NBook authors" shelf).
// Provider: Firebase. To move to another backend, import a provider module that sets the same
// window.NBookCatalog API instead (see docs/architecture.md). Pages load this file, never the provider.
import './firebase/catalog.js';
