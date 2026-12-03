# Sign-in on our own origin (Firebase auth proxy)

## The problem this solves

`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` currently points at `kalmeron-two.firebaseapp.com`.
That makes the Google sign-in popup/redirect a **third-party** context. Browsers
that block third-party storage (Safari, Chrome incognito, Firefox with ETP)
finish the Google consent screen and then hand nothing back to the app: the user
lands on `/auth/login` again, signed out.

This was reproduced twice on 2026-12-03 with a real Google account: consent
completed, app never received a session.

## What is already in the code

`next.config.ts` rewrites:

| Source | Destination |
|---|---|
| `/__/auth/:path*` | `https://<project>.firebaseapp.com/__/auth/:path*` |
| `/__/firebase/:path*` | `https://<project>.firebaseapp.com/__/firebase/:path*` |

The project id comes from `NEXT_PUBLIC_FIREBASE_PROJECT_ID` (fallback
`kalmeron-two`), so the destination stays correct after the switch below.

`test/auth-proxy.test.ts` fails if these rewrites are removed.

These rewrites are **inert today**: with authDomain still on `firebaseapp.com`,
nothing requests `/__/auth`. Adding them does not change the current login path.

## The switch (two steps, in this order)

1. **Firebase console (owner's account, cannot be done from the repo):**
   Authentication → Settings → Authorized domains → **Add domain** →
   `kalmeron-two.vercel.app`.
   Sign-in fails with `auth/unauthorized-domain` until this exists.

2. **Vercel env (agent can do this):**
   set `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=kalmeron-two.vercel.app` for
   Production, then redeploy. Nothing else changes.

## After switching

- Verify: open `/auth/login` in Safari or Chrome incognito, sign in, and confirm
  the app reaches a signed-in page instead of bouncing back to `/auth/login`.
- Roll back by restoring `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=kalmeron-two.firebaseapp.com`
  and redeploying. The rewrites can stay; they are harmless.

## Not covered

- Custom domain: if the project moves to a real domain, add that domain to
  Authorized domains and set authDomain to it, same as above.
- The mobile/desktop deep-link flows are untouched by this change.
