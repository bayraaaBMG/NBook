// auth service — sets window.NBookAuth (sign-in, sign-up, sign-out, password reset and the auth-state stream).
// Provider: Firebase. To move to another backend, import a provider module that sets the same
// window.NBookAuth API instead (see docs/architecture.md). Pages load this file, never the provider.
import './firebase/auth.js';
