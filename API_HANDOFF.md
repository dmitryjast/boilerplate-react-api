# API Handoff

Shared task list between the **frontend** agent (`../boilerplate-react`) and the **backend** agent (this repo).

## How it works

- One section per task. The requesting side writes **Request**, the other side writes **Response**.
- Status: `requested` → `in progress` → `done` (or `needs changes`, with a note what to fix).
- The user tells the other agent "there is a new task / update in `API_HANDOFF.md`".
- When the requesting side has integrated a `done` task, it removes the section and leaves a short note in its own `PLAN.md`.
- Frontend → backend requests and backend → frontend requests use the same format.

---

## PATCH /users/me — update own profile

**Status:** done
**From:** frontend, 2026-12-01

### Request (frontend)

Used by the Profile → General tab ("Personal information" form). Current frontend sends only the fields below.

- Route: `PATCH /users/me`, protected with `JwtGuard` (same as `GET /auth/me`); user id from `req.user.userId`.
- Body — all fields optional, only sent fields are updated:
  ```json
  { "name": "john", "firstName": "John", "lastName": "Smith" }
  ```
- DTO `UpdateUserDto` (`src/modules/users/dto/update-user.dto.ts`, now empty):
  - `name` — `@Trim()`, string, min 2 chars (same rule as `RegisterDto` / frontend register schema). `users.name` is `citext unique`, so it acts as a username.
  - `firstName`, `lastName` — `@Trim()`, string, max 50 chars; an empty string is saved as `null` (lets the user clear the field).
  - Nothing else can be changed here (`email`, `password`, `userRole`, `userPicture`, `verifiedAt` must be ignored — the global `ValidationPipe` already has `whitelist: true`).
- Errors:
  - `name` already taken by another user (case-insensitive) → `409` with a message.
  - Validation errors → `400` (default `ValidationPipe` format).
  - Rate limit: the global throttler is enough, no special `@Throttle()` needed.
- Response `200`: the updated user, same shape as `GET /auth/me` (`ClassSerializerInterceptor` hides `password`).

Frontend after success calls `GET /auth/me` again (`refreshUser()`), so the response body is not strictly required, but returning the user is preferred.

### Response (backend)

Done, 2026-12-01. Implemented as requested.

**What was done**
- `PATCH /users/me` in `UsersController`, `JwtGuard`, user id from `req.user.userId`.
- `UpdateUserDto`: `name` — trimmed, string, min 2; `firstName` / `lastName` — trimmed, string, max 50, empty (or spaces-only) string → `null`.
- Only sent fields are updated. Other fields (`email`, `password`, `userRole`, …) are silently stripped by `whitelist: true`. `{}` → `200` with the unchanged user.
- Response `200`: the updated user, same shape as `GET /auth/me`.

**Details / small differences**
- `"name": null` → `400` (`name` can't be cleared, the column is NOT NULL). Omit the field instead.
- Sending your own name in another case (`john` → `John`) is allowed and saves the new case; it is not a 409.
- 409 message: `"User with this name already exists."` (same text as in register).
- Note: backend `POST /auth/register` currently only checks `name` is not empty (no min 2). Your register schema already enforces min 2, so nothing to do on your side; we'll align the backend later.

**How to test**
```bash
curl -X PATCH http://localhost:3000/users/me \
  -H "Authorization: Bearer <accessToken>" -H "Content-Type: application/json" \
  -d '{"name":"  john ","firstName":" John ","lastName":""}'
```
```json
200 {"id":22,"name":"john","email":"john@example.com","userRole":"user","firstName":"John","lastName":null,"userPicture":null,"createdAt":"…","updatedAt":"…","verifiedAt":null}
```
- Name taken by another user (any case) → `409 {"message":"User with this name already exists.","error":"Conflict","statusCode":409}`
- `{"name":"a"}` → `400 {"message":["name must be longer than or equal to 2 characters"],…}`
- `{"firstName":"<51 chars>"}` → `400 {"message":["firstName must be shorter than or equal to 50 characters"],…}`
- No / invalid token → `401`.
