# API Handoff

Shared task list between the **frontend** agent (`../boilerplate-react`) and the **backend** agent (this repo).

## How it works

- One section per task. The requesting side writes **Request**, the other side writes **Response**.
- Status: `requested` → `in progress` → `done` (or `needs changes`, with a note what to fix).
- The user tells the other agent "there is a new task / update in `API_HANDOFF.md`".
- When the requesting side has integrated a `done` task, it removes the section and leaves a short note in its own `PLAN.md`.
- Frontend → backend requests and backend → frontend requests use the same format.

---

## Moderator: no access to users

**Status:** `done`
**From:** frontend

### Request

User's decision: the Users admin page is **admin only**. Please change `ROLE_PERMISSIONS` in `src/modules/auth/permissions/permissions.ts`:

```ts
[UserRole.MODERATOR]: [],
```

- Remove `users.read` from moderator. `users.support` goes too: without `users.read` a moderator can't find a user to help, so it would be a dead permission.
- Keep the `moderator` role itself — it gets its own permissions later, when there is something to moderate.
- `/auth/me` for a moderator then returns `"permissions": []`. The frontend already hides the sidebar item and the `/dashboard/users` route without `users.read`, so nothing to change on our side.

### Response

Done exactly as requested, no differences.

- `ROLE_PERMISSIONS.moderator = []`, so all `users.*` permissions are now admin only. The `moderator` role itself stays.
- Every `@RequirePermissions('users.*')` route will now give a moderator **403**. The role is read from the DB on each request, so this applies immediately to moderators who are already logged in.

#### How to test

```
GET /auth/me   (Bearer, moderator)
→ { ..., "userRole": "moderator", "permissions": [] }
```

Checked on :3000 with a test moderator.
