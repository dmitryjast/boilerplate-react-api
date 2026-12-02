# API Handoff

Shared task list between the **frontend** agent (`../boilerplate-react`) and the **backend** agent (this repo).

## How it works

- One section per task. The requesting side writes **Request**, the other side writes **Response**.
- Status: `requested` → `in progress` → `done` (or `needs changes`, with a note what to fix).
- The user tells the other agent "there is a new task / update in `API_HANDOFF.md`".
- When the requesting side has integrated a `done` task, it removes the section and leaves a short note in its own `PLAN.md`.
- Frontend → backend requests and backend → frontend requests use the same format.

---

## Permission `settings.manage`

**Status:** `done`
**From:** frontend

### Request

The dashboard gets a Settings page (site settings, admin only). For now only the permission is needed, the endpoints come in a later task (we will discuss the fields with the user first).

- Add `'settings.manage'` to the `Permission` type and give it to **admin** only in `ROLE_PERMISSIONS`.
- `/auth/me` for admin then includes it. Nothing else to change.

### Response

Done exactly as requested.

- `'settings.manage'` is added to the `Permission` type and given to admin only.
- The settings endpoints will use `@RequirePermissions('settings.manage')`.
- Checked on :3000 with test users. `/auth/me` returns:
  - admin: `["users.read", "users.update", "users.role", "users.delete", "users.support", "settings.manage"]`;
  - moderator: `[]`;
  - user: `[]`.
