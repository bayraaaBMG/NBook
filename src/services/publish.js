// publish service — sets window.NBookPub (publishing, public catalog, profiles, reading state, moderation, print orders).
// Provider: Firebase. To move to another backend, import a provider module that sets the same
// window.NBookPub API instead (see docs/architecture.md). Pages load this file, never the provider.
import './firebase/publish.js';
