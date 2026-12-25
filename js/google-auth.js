/* ============================================================
   Google Sign-In -- a second, additive way to authenticate,
   alongside the existing shared-code gate (js/cloud-auth.js). A
   real per-person identity is what makes board/coach/parent
   invites possible at all: the gate's shared per-team accounts
   have no way to tell two parents on the same team apart, let
   alone grant one of them something the other doesn't have.

   Uses Firebase's own compat SDK (loaded via <script> tags in
   index.html, before this file) rather than hand-rolled REST calls
   -- unlike cloud-auth.js's gate flow, a real OAuth round-trip
   with Google isn't something to get subtly wrong by hand, and the
   compat build keeps this a classic script, matching the rest of
   the app. The SDK also means session persistence/refresh is
   handled internally -- no refresh-token REST plumbing to write,
   unlike cloud-auth.js's gate sessions.

   window.googleAuth.signIn()        -- prompts Google sign-in, returns
     the signed-in user, or null if the flow left the page (redirect
     fallback below -- the real result arrives via onReady() on the
     page it lands back on, not as this call's return value).
   window.googleAuth.signOut()
   window.googleAuth.hasSession()    -- sync
   window.googleAuth.currentUser()   -- sync, {uid, email, emailVerified, name,
     realName} or null. name falls back to the email; realName is '' instead.
   window.googleAuth.setName(name)   -- puts a name on the account
   window.googleAuth.getIdToken()    -- async, auto-refreshed by the SDK
   window.googleAuth.sendEmailLink(email, url), isEmailLink(href),
     savedEmail(), finishEmailLink(href, email) -- sign in by emailed link.
   window.googleAuth.onReady(fn)     -- fires once with the initial user (or
     null) as soon as Firebase has checked for a persisted session -- this
     is what drives resuming a Google session on page reload, the same
     role auth.js's tryResume() plays for the gate flow.
   ============================================================ */
(function () {
  let auth = null;
  let readyCallbacks = [];
  const signedOutCallbacks = [];
  let initialUser; // undefined = not yet known, null = known-signed-out
  const EMAIL_KEY = 'lybsEmailForSignIn';

  // The Firebase script comes from a CDN, so with no signal (and no saved
  // copy yet) it may simply not be there. Nothing below should crash on that.
  function sdkMissing() { return typeof firebase === 'undefined'; }

  function ensureInit() {
    if (auth) return;
    if (sdkMissing()) {
      const err = new Error('Firebase script not loaded');
      err.code = 'app/no-sdk';
      throw err;
    }
    firebase.initializeApp({
      apiKey: window.FIREBASE_API_KEY,
      authDomain: window.FIREBASE_AUTH_DOMAIN,
    });
    auth = firebase.auth();
    auth.onAuthStateChanged(user => {
      if (initialUser === undefined) {
        initialUser = user || null;
        const toRun = readyCallbacks;
        readyCallbacks = [];
        toRun.forEach(fn => fn(initialUser));
      } else if (!user) signedOutCallbacks.forEach(fn => { try { fn(); } catch (e) {} });
    });
    // A redirect-flow sign-in (see the popup-failure fallback in signIn()
    // below) finishes here, on whichever page load it lands back on.
    auth.getRedirectResult().catch(err => {
      console.error('Google redirect sign-in failed:', err);
    });
  }

  function toUser(fbUser) {
    if (!fbUser) return null;
    return { uid: fbUser.uid, email: fbUser.email, emailVerified: fbUser.emailVerified, name: fbUser.displayName || fbUser.email, realName: String(fbUser.displayName || '').trim() };
  }

  window.googleAuth = {
    onReady(fn) {
      if (sdkMissing()) return; // no SDK, so no session to report
      ensureInit();
      if (initialUser !== undefined) fn(toUser(initialUser));
      else readyCallbacks.push(user => fn(toUser(user)));
    },
    // Hears about a sign-out after the page opened, in this tab or another one.
    onSignedOut(fn) { signedOutCallbacks.push(fn); },
    hasSession() {
      if (sdkMissing()) return false;
      ensureInit();
      return !!auth.currentUser;
    },
    currentUser() {
      if (sdkMissing()) return null;
      ensureInit();
      return toUser(auth.currentUser);
    },
    async getIdToken() {
      ensureInit();
      if (!auth.currentUser) throw new Error('No Google session');
      try {
        return await auth.currentUser.getIdToken();
      } catch (e) {
        // Rethrown as our own Error (same message and code): an error made
        // inside the cross-origin SDK script never reaches the page's
        // unhandledrejection handler, so a tab would sit on Loading for good.
        const err = new Error(e && e.message);
        err.code = e && e.code;
        throw err;
      }
    },
    async signIn() {
      ensureInit();
      const provider = new firebase.auth.GoogleAuthProvider();
      try {
        const result = await auth.signInWithPopup(provider);
        return toUser(result.user);
      } catch (err) {
        // A popup that never opened or got torn down by the OS -- known to
        // happen specifically inside an installed, standalone-mode PWA on
        // iOS Safari. Fall back to a full-page redirect instead; the result
        // comes back through getRedirectResult() above on the next load.
        // auth/popup-closed-by-user is deliberately NOT included here --
        // that means they chose to cancel, not that the popup failed, and
        // forcing a full-page redirect after a deliberate cancel would be
        // the more surprising behavior of the two.
        const popupFailures = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'];
        if (popupFailures.includes(err.code)) {
          await auth.signInWithRedirect(provider);
          return null;
        }
        throw err;
      }
    },
    // The name on the account. Someone who signs in by emailed link has none
    // until it's set here; after that every phone and app of theirs has it.
    async setName(name) {
      ensureInit();
      if (!auth.currentUser) throw new Error('Not signed in');
      await auth.currentUser.updateProfile({ displayName: String(name || '').trim().slice(0, 60) });
      return toUser(auth.currentUser);
    },
    async signOut() {
      if (sdkMissing()) return;
      ensureInit();
      await auth.signOut();
    },
    // Sign in with a link sent by email, no password and no Google account
    // needed (the Practice Schedule's team code sign-up). Firebase marks
    // the address as checked once the link is opened, which the database
    // rules ask for before a join request goes in. Needs "Email link" turned
    // on under Email/Password in the Firebase console.
    async sendEmailLink(email, url) {
      ensureInit();
      await auth.sendSignInLinkToEmail(email, { url, handleCodeInApp: true });
      try { localStorage.setItem(EMAIL_KEY, email); } catch (e) {}
    },
    isEmailLink(href) {
      if (sdkMissing()) return false;
      ensureInit();
      return auth.isSignInWithEmailLink(href);
    },
    savedEmail() { try { return localStorage.getItem(EMAIL_KEY) || ''; } catch (e) { return ''; } },
    async finishEmailLink(href, email) {
      ensureInit();
      const result = await auth.signInWithEmailLink(email, href);
      try { localStorage.removeItem(EMAIL_KEY); } catch (e) {}
      return toUser(result.user);
    },
  };
})();
