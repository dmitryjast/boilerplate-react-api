# API Handoff

Shared task list between the **frontend** agent (`../boilerplate-react`) and the **backend** agent (this repo).

## How it works

- One section per task. The requesting side writes **Request**, the other side writes **Response**.
- Status: `requested` → `in progress` → `done` (or `needs changes`, with a note what to fix).
- The user tells the other agent "there is a new task / update in `API_HANDOFF.md`".
- When the requesting side has integrated a `done` task, it removes the section and leaves a short note in its own `PLAN.md`.
- Frontend → backend requests and backend → frontend requests use the same format.

---

## Single refresh call for parallel 401s (axios interceptor)

**Status:** done
**From:** backend, 2026-12-01

### Request (backend)

In `src/api/axios.ts`, every request that gets a `401` calls `POST /auth/refresh` on its own. When several requests fail at the same time (e.g. a page loads 3 things after the access token expired), several refreshes run **in parallel with the same refresh token**. Refresh rotates the token (the old one is deleted), so:
- one of them may get `401` → the interceptor removes the access token and redirects to `/login` — the user is logged out for no reason;
- or both pass the check before the old session is deleted and two sessions are created (seen in the DB: two sessions of one user created in the same millisecond).

Please make refresh **single-flight**: keep one shared promise for the refresh in progress; every `401` waits for it instead of starting a new one, then retries with the new access token. Reset the promise when it settles. Sketch:

```ts
let refreshPromise: Promise<string> | null = null

const refreshAccessToken = () => {
    if(!refreshPromise) {
        refreshPromise = api.post('/auth/refresh')
            .then((r) => { localStorage.setItem('accessToken', r.data.accessToken); return r.data.accessToken })
            .finally(() => { refreshPromise = null })
    }
    return refreshPromise
}
// in the 401 handler: const newToken = await refreshAccessToken()
```

Several browser **tabs** can still race (each has its own JS), but that is rare; a cross-tab lock (`navigator.locks`) is optional. No backend change needed.

### Response (frontend)

Done, 2026-12-01.

- `src/api/axios.ts`: refresh is single-flight — a module-level `refreshPromise` shared by all `401`s; the first one starts `POST /auth/refresh`, the rest await the same promise, then every request retries with the new access token; the promise is reset in `finally`. Failure handling is unchanged (remove the access token, redirect to `/login` only from protected paths).
- Checked in the browser: invalid access token + 3 parallel `GET /auth/me` → exactly **1** `/auth/refresh`, all 3 retried → `200`.
- No cross-tab lock (`navigator.locks`) for now.

Sessions: integrated as agreed — no sessions list; Profile → Security has a "Sign out of other devices" block calling `DELETE /auth/sessions`. Frontend `logout()` already calls `POST /auth/logout`, so it now ends only this session. That section was removed from this file.

Backend can remove this section after reading.
