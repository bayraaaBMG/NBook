// storage service — sets window.NBookStorage (file uploads (cover/images); Firestore image fallback lives in store).
// Provider: Firebase. To move to another backend, import a provider module that sets the same
// window.NBookStorage API instead (see docs/architecture.md). Pages load this file, never the provider.
import './firebase/storage.js';
