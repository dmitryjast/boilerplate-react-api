# PLAN

Живой файл. Обновлять в конце **каждой** сессии: что сделано, что в работе, что дальше. Устройство проекта описано в [DEVELOPMENT.md](./DEVELOPMENT.md).

Tasks with the frontend (`../boilerplate-react`, separate agent) go through [API_HANDOFF.md](./API_HANDOFF.md): check it at the start of each session.

_Последнее обновление: 2026-12-02_

## Текущее состояние

Готово: регистрация/логин, access + refresh (ротация, сессии в БД), logout, `/auth/me`, роли и права (`ROLE_PERMISSIONS`, `@RequirePermissions`, роль из БД на каждом запросе), сброс пароля по email, верификация email (ссылка или код), отправка писем в фоне, `setup`-скрипт и сиды (admin, settings).

Готово также: `POST /contact`, rate limiting, `PATCH /users/me` (свой профиль), смена email с подтверждением по ссылке.

Не начато: admin-CRUD пользователей, API настроек, ограничения для неверифицированных пользователей, миграции.

## В работе

- [ ] —

## TODO (по приоритету)

### P1 — баги и безопасность
- [x] DTO с class-validator для `forgot-password`, `reset-password` (`newPassword` min 8), `verify-email`.
- [x] Включить `whitelist: true` и `transform: true` в `ValidationPipe`. `forbidNonWhitelisted` не включали: лишние поля молча вырезаются.
- [x] `register`: уникальность `name` и `email` без учёта регистра (`citext`), 409 вместо 500, обрезка пробелов.
- [x] `settings.seed`: не создавать дубль, если запись уже есть.
- [x] Rate limiting (`@nestjs/throttler`) на login / forgot-password / verify-email / send-verification.
- [x] После сброса пароля удалять все сессии пользователя.
- [ ] `POST /auth/verify-email` (and `reset-password`?) answer 401 for an invalid / expired link, while everything newer uses 400: the frontend axios interceptor treats 401 as an expired access token. Check with the frontend and switch to 400 (noticed 2026-12-02).

### P2 — функциональность
- [ ] `POST /contact` (contact form from the frontend):
  - [x] `ContactDto` and `ContactModule`.
  - [x] Email to the team: `contact.hbs`, `CONTACT_EMAIL`, `replyTo` = sender.
  - [x] Respond without waiting for SMTP: save to `contact_messages`, then send in background (`sentAt` set on success).
  - [x] Rate limit: 5 per 10 min per IP.
  - [ ] Optional: honeypot field.
- [ ] `UsersController`: CRUD для admin (in progress via handoff tasks: list done; search/filters/sort, role change, delete, support actions next). Заполнить пустой `create-user.dto.ts`.
  - [x] Change password while logged in: `POST /auth/change-password` (handoff task).
  - [x] `PATCH /users/me` (name, firstName, lastName), handoff task from the frontend.
  - [x] `DELETE /users/me` — delete own account (handoff task).
  - [x] Email notification prefs + unsubscribe (handoff task): `/users/me/notifications`, `/notifications/unsubscribe*`, `NotificationsService.sendOptional()`.
  - [x] User picture: `POST` / `DELETE /users/me/picture` (handoff task).
  - [x] Email change: `POST /users/me/email`, `POST /auth/confirm-email-change`, `DELETE /users/me/email`, `pendingEmail` in `me` (handoff task).
- [ ] `RegisterDto.name`: add `@MinLength(2)` to match the frontend schema and `PATCH /users/me` (now only `@IsNotEmpty`).
- [ ] `SettingsController`: публичный `GET /settings`, `PATCH /settings` для admin. Uploads for `logo` / `favicon` should reuse `FileStorage` (`storage/` module), like user pictures.
- [ ] Решить, что делать с неверифицированными пользователями: guard или флаг в ответе `me`.
- [ ] Повторная отправка письма с кулдауном.
- [x] ~~Sessions list~~ — decided with the user (2026-12-01) not to build it; instead logout ends only the current session and `DELETE /auth/sessions` ends all others. `sessions.device` stays unused (could be dropped). If the list is ever needed: rotate the refresh token inside the same session row (stable id/createdAt), put `sid` in both tokens, store UA/IP/lastUsedAt, `ua-parser-js@1` (v2 is AGPL).
- [ ] Чистить просроченные сессии, токены верификации и сброса (cron или при обращении). Sessions: per user on every new session — done; users who never come back still leave rows (needs a periodic job).

### P3 — инфраструктура и качество
- [ ] Users search uses `ILIKE '%…%'` (sequential scan). Fine for thousands of rows; for big tables add `pg_trgm` GIN indexes on name / email / first / last name.
- [ ] Email queue (BullMQ + Redis) with retries: requests only enqueue the email and respond at once, a worker sends it and retries on SMTP errors. Then `forgot-password` / `send-verification` stop waiting for SMTP too. Not now, later.
- [ ] Обновить `.env.example` до полного списка переменных.
- [ ] Перевести `process.env` на `ConfigService`. Брать сроки токенов из env или удалить `JWT_EXPIRES_IN`.
- [ ] Отдельный секрет для refresh-токена (`JWT_REFRESH_SECRET`). The main risk (refresh accepted as access) is fixed with the `type` claim (2026-12-01); a separate secret is still nice to have.
- [ ] After 2026-12-31: in `RefreshStrategy` stop accepting refresh tokens without `type` (all legacy ones have expired by then).
- [ ] Миграции TypeORM для прода вместо `synchronize`.
- [ ] Путь к шаблонам писем через `__dirname`, чтобы прод работал из `dist`.
- [ ] Решить, держать ли `*.spec.ts` в git. Починить заготовки спеков (9 падают без моков; note: `*.spec.ts` are gitignored, so the new guard / changeRole specs stay local too). Написать тесты на auth-флоу (e2e).
- [ ] Прогнать `npm run format` по всему проекту (отдельным коммитом).
- [ ] Миграция для прода: `CREATE EXTENSION citext` и перевод `users.name` и `users.email` в `citext` (см. DEVELOPMENT.md → «База данных»).
- [ ] Swagger (`@nestjs/swagger`).
- [ ] Docker / docker-compose (api + postgres).
- [ ] Move file storage to S3 (or R2 / Spaces / MinIO) — decided with the user to do later, before deploying to Docker / cloud or running more than one API instance. Steps: `S3FileStorage` (`put` / `delete` via `@aws-sdk/client-s3`), switch `useClass` in `StorageModule`, `fileUrl()` → bucket / CDN URL, env for keys and bucket, copy existing `uploads/` files with the same keys (DB stores keys, so no data migration).
- [ ] Почистить README от шаблона NestJS.
- [ ] `admin.seed.ts`: no validation — email format, password min 8, trimming; if the email is already taken `create()` crashes with a raw unique violation; admin is created unverified (`verifiedAt` null).

## Открытые вопросы

- Логин без подтверждённого email: разрешать или блокировать?
- Нужен ли глобальный префикс `/api`?
- ~~`logout` сейчас выходит со всех устройств. Нужен ли выход только с текущего?~~ Resolved 2026-12-01: only the current one.
- Где будут храниться файлы (`userPicture`, `logo`, `favicon`): локально или в S3? For now local `uploads/` behind `FileStorage`; S3 = new class + one line in `StorageModule`. For prod with local files: Docker volume + backups.

## Лог сессий

Новые записи добавлять сверху. Держать примерно 10 последних, старые удалять.

### 2026-12-02
- Handoff task "Permission `settings.manage`" done: added to `Permission` and admin in `ROLE_PERMISSIONS`. Checked `/auth/me` for admin / moderator / user with test users (deleted). Settings endpoints: later task, fields to be discussed with the user.
- Handoff task "Unverify a user's email (admin)" done: `DELETE /users/:id/verify` → `UsersService.unverifyByAdmin` (conditional update `verifiedAt IS NOT NULL` → null, 404 only when nothing updated and the user doesn't exist, logged). `User.verifiedAt` typed `Date | null` with explicit `type: 'timestamp'` (same DB type, `synchronize` changed nothing). Checked with curl on :3000: 401/403/403/400/404, unverify, repeat (no write, `updatedAt` same), sessions and token untouched, self, verify again. Test users deleted, admin id 7 untouched.
- Handoff tasks "Users list: search and sort" and "Delete a user (admin)" done. `ListUsersQueryDto`: `search` (`@Trim`, ≤100), `sort` (`USER_SORTS`, `@IsIn`); `UsersService.list` now uses a QueryBuilder (alias `u`): escaped ILIKE over 5 expressions (`concat_ws` for full name), `applySort()` (display name expression, `NULLS FIRST/LAST`, role rank via `array_position` over `ROLE_ORDER`, `id` tie-breaker). `DELETE /users/:id` → `UsersService.deleteByAdmin` (own 403, last-admin lock, CASCADE, log, `sendAccountDeletedByAdmin` after commit) + picture file. Spec renamed to `users.service.admin.spec.ts` (changeRole + deleteByAdmin, 10 tests). Checked with curl on :3000 with 5 test users: all 8 sorts, search cases (full name, case, trim, `%` `_` `\` literal, email part), 400s, paging; delete: own/moderator/user/abc/unknown, children rows 0, picture file removed, old token 401, repeat 404, deleting another admin. Test data deleted, admin id 7 untouched.
- Handoff task "Edit a user (admin)" done: `GET /users/:id`, `PATCH /users/:id` (reuses `UpdateUserDto` + `updateProfile`), `PATCH /users/:id/role` (`ChangeRoleDto`, `changeRole` now returns void and logs), `POST /users/:id/verify` (`verifyByAdmin`: sets `verifiedAt` only if null + deletes `email_verifications` rows, one transaction, logged). New `common/pipes/ParseIdPipe`, `getForAdmin()` with `USER_DETAIL_COLUMNS`. Admin `:id` routes placed after `me` routes. Checked with curl on :3000 (test users, admin id 7 untouched): ids 400/404, permissions 401/403, PATCH me still works, extra fields (`userRole`, `email`, `password`) stripped, 409, role own/invalid/missing/same/unknown/demote another admin, verify (pending rows deleted, old link rejected, repeat keeps `verifiedAt`). Last-admin rule covered by the unit test (not testable via curl without touching the real admin). Note: global `ValidationPipe` converts numeric params with `Number()` (`1e3` → 1000) before param pipes.
- Handoff task "Users list (admin)" done: `GET /users` (`@RequirePermissions('users.read')`), `ListUsersQueryDto` (page 1–1 000 000, limit 1–100), `UsersService.list()` with an explicit column `select` (removed the unused `findAll()` that returned whole rows). Checked with curl on :3000 (test users + SQL roles): 401 / 403 user / 403 moderator / 200 admin, live demotion → 403, exact fields, picture URL, invalid values 400, past end → `[]`, unknown params ignored, `limit=1` walk over all users matches SQL order. Test users deleted, admin id 7 untouched.
- Handoff task "Moderator: no access to users" done: `ROLE_PERMISSIONS.moderator = []` (users admin page is admin only, user's decision; role kept for future moderation). Guard spec updated. Checked: test moderator → `/auth/me` `permissions: []`.
- Handoff task "Roles and permissions" done. `UserRole` = `admin` | `moderator` | `user` (`editor` / `manager` removed; the DB had no such rows, `synchronize` rebuilt the enum). `auth/permissions/`: `Permission` union + `ROLE_PERMISSIONS` + `permissionsOf()` / `hasPermissions()`, `@RequirePermissions(...)` (= `JwtGuard` + `PermissionsGuard`, 403 with a message). Removed the unused `@Roles` / `RolesGuard` (and the duplicated `ROLES_KEY`). Fresh role: access token is now `{ userId, type }`, `JwtStrategy` loads the user by id on each request (one PK query) → role changes and account deletion apply immediately. `/auth/me` returns `permissions`. `UsersService.changeRole()` with the safety rules (not own role, not the last admin; admin rows locked `FOR UPDATE` in a transaction) — the endpoint comes with the admin Users task. Kept 403 for an admin deleting their own account (the frontend already shows this). Checked with curl on :3000: test user → `user []`, SQL role change → `/auth/me` with the same token shows `moderator` / `admin` with their permissions, refresh as Bearer 401, deleted user's token 401. Unit tests: guard (4) and changeRole (5) pass. Test user deleted, admin id 7 untouched.
- Mistake to avoid: I ran `git stash` / `stash pop` to compare lint output while the user's watch server was running — it reloaded twice on the reverted code. Nothing broke (enum stayed `{admin,moderator,user}`), but don't touch the working tree that way.

### 2026-12-01
- Handoff task 7 done: email notification preferences + unsubscribe. New module `notifications/`: `users.notificationPrefs` jsonb (opt-in, excluded from `/auth/me`), GET/PATCH `/users/me/notifications`, public unsubscribe info / unsubscribe / one-click (RFC 8058, `@SkipThrottle`), HMAC unsubscribe token (own derived key, no expiry), `MailService.sendOptionalEmail` (headers) used only via `NotificationsService.sendOptional()` (checks pref, refuses templates without `{{unsubscribeUrl}}`). Checked: sendOptional with fake deps via ts-node (opted out → not sent; template without link → throws; opted in → headers + URLs), endpoints with curl on :3000 (defaults, partial PATCH, extra field stripped, non-boolean 400, info masked email, tampered / forged / access-token / unknown user → 400, idempotent unsubscribe, one-click as Gmail sends it, 120 one-click requests not throttled, unsubscribe after account deletion → 400). Test user deleted.
- Security fix found during the task: refresh token worked as a Bearer access token (same `JWT_SECRET`, no type check) — `/auth/me` with a refresh token → 200. Added `type` claim (`access` / `refresh`) checked in both strategies; legacy untyped refresh tokens still accepted for refresh (checked: legacy → 200, refresh as bearer → 401, access in refresh cookie → 401). No forced logout.
- Frontend made refresh single-flight in `axios.ts` (checked: 3 parallel 401s → 1 refresh) and integrated the reduced sessions scope ("Sign out of other devices" button). Our request section removed from `API_HANDOFF.md`. Refresh-token reuse detection is now possible (only cross-tab races remain).
- Handoff task 6 (active sessions) done in reduced scope after discussing with the user: no sessions list. `logout` ends only the current session (by cookie), `DELETE /auth/sessions` ends all others (or all + fresh session/cookie if the current one isn't identified), expired sessions of the user are deleted on every new session. Refactored: `SessionsService.findByRefreshToken`, `deleteAllExcept` returns whether it kept one, `deleteExpiredByUserId`; `AuthService.startFreshSession` shared with change-password. Checked with curl on :3000 (expired rows removed on login; logout keeps other devices; logout without cookie changes nothing; end-others keeps the cookie's session, others 401; without cookie → 1 fresh session + Set-Cookie, all old cookies 401; no token 401). Test user deleted.
- Found: the frontend runs parallel refreshes with the same token (explains two sessions created in the same ms seen earlier) → new backend → frontend request "single refresh call" in `API_HANDOFF.md`. Possible later: refresh-token reuse detection, only after that is fixed.
- Handoff task 5 done: `POST /auth/change-password` (`JwtGuard`, 10/15 min). Wrong / same password → 400, cancels a pending email change, `password-changed.hbs` notice with a link to `${FRONTEND_URL}/forgot`. `logoutOtherDevices` (default true): delete all sessions + issue a new session and refresh cookie to this device, instead of identifying the current session as the frontend suggested (always works, also kills this device's old refresh token) — explained in the Response. Checked with curl on :3000: validation 400s, no token 401; success → 1 session, new Set-Cookie, old cookie 401, other device 401, new cookie 200, same access token still 200, pending change gone, old password login 401; with `false` → no Set-Cookie, sessions unchanged. Test user deleted.
- Handoff task 4 done: user picture upload/remove (the frontend renamed "avatar" → "picture" mid-task). User installed `sharp` 0.35.6 and `@types/multer`. New `storage/` module (`FileStorage` abstract + `LocalFileStorage`, `fileUrl()`), `UserPictureService`, static `/uploads` in `main.ts`, `/uploads` in `.gitignore`, new env `PUBLIC_URL` (added to `.env`, `.env.example`, `setup.js`). DB keeps the key, responses get the full URL via `@Transform` on `User.userPicture`. Checked with curl on :3000 with generated files: JPG with EXIF / PNG / WebP → 200, stored WebP 256×256 without EXIF/ICC/XMP; GIF, SVG, HTML-as-.jpg, truncated JPEG → 400; 5.9 MB → 413; 20000×20000 PNG bomb (1.2 MB) → 400 "resolution too large" (`sharp.metadata()` itself throws on the pixel limit); wrong field / 2 files / extra field / no file → 400; old file deleted on re-upload; remove → null + file gone + old URL 404; account deletion removes the file; static headers (nosniff, CSP, CORP, immutable 1y cache), no dir listing, traversal → 404. Throttle (10/15 min) was hit during testing as expected. Test user deleted, `uploads/` empty.
- At the user's request set `userRole = admin` for `admin@mail.com` (id 7) by SQL: the local DB had no admin, so the 403 protection of `DELETE /users/me` didn't cover it. `settings` still has 0 rows (`npm run seed` is safe now: it skips the admin and creates settings).
- Handoff task 3 done: `DELETE /users/me` (password, 403 for admins, hard delete via CASCADE, refresh cookie cleared, `account-deleted.hbs` notice in background, 10 / 15 min). `UsersService` now uses `MailService`. Checked with curl on :3000: empty / missing / wrong password → 400, admin → 403 (nothing deleted), success → 200 + cookie cleared + user and all 4 child rows gone, then old access token → 401 on `me`, refresh 401, login 401, repeat delete 404, no token 401. Test user deleted. Possible later: grace period instead of hard delete (frontend mentioned).
- Frontend finished both handoffs: email change is integrated (Profile → Email, `/confirm-email-change` with the "Log out of all other devices" checkbox, `/cancel-email-change`), and tokens are removed from the URL on `/reset-password`, `/verify-email` and both email-change pages + global `strict-origin-when-cross-origin` referrer policy. Checked in their code (read-only), contract matches. Our request section removed from `API_HANDOFF.md`; the file has no open tasks now.
- Security review of the email change, after questions from the user. Added: (1) `resetPassword` deletes a pending email change (before, a change requested by someone with a stolen password survived a password reset); (2) "It wasn't me" link in the old-email notice: separate `cancelToken`, `POST /auth/cancel-email-change` deletes the change and all sessions; (3) `logoutOtherDevices` on confirm (default true, the user asked for it to be a choice), keeps the confirming browser's session via `SessionsService.deleteAllExcept()`. The choice is on confirm, not on request: the session id changes on every refresh (≤15 min), so a session remembered at request time would be gone by then. Found and fixed while testing: refresh tokens had only `{ userId, iat }`, so two issued in the same second were identical → added `jti`. All checked with curl on :3000 (reset drops pending; cancel link 400/200/reused 400, sessions → 0; confirm with false keeps all, default keeps only the cookie's session, others get 401 on refresh; without cookie → 0 sessions; non-boolean → 400). Handoff Response updated; new backend → frontend request: remove tokens from the URL after reading.
- TODO when password change is implemented: it must also call `EmailChangeService.cancel()` and probably end other sessions. → Done the same day, see the entry above.
- Handoff task 2 done: email change. New entity `EmailChange` (`email_changes`, created by `synchronize`) and `EmailChangeService` in `users/email-change/`, exported from `UsersModule` (which now imports `MailModule`). 3 new templates: `email-change-confirm`, `email-change-requested`, `email-changed`. All emails in background. Checked with curl on :3000: wrong password / same email (any case) / bad body → 400, taken email → 409, `pendingEmail` in `me` and `PATCH /users/me`, cancel (twice → 200), expired → `pendingEmail` null + confirm 400, email taken before confirm → 409 and pending dropped, wrong token / unknown user / reused link → 400, success → email + `verifiedAt` changed, login works with the new email and fails with the old one. Confirm was tested by writing a bcrypt hash of a known token to the DB (the real token is only in the email). Emails themselves were not checked in Mailtrap. Test users deleted.
- New workflow: tasks with the frontend agent go through `API_HANDOFF.md` (statuses requested → in progress → done / needs changes; we never delete sections, the frontend removes them after integrating; frontend code is read-only for us).
- First handoff task done: `PATCH /users/me` (`JwtGuard`). `UpdateUserDto`: `name` trimmed, min 2, `null` rejected (`@ValidateIf` instead of `@IsOptional`, column is NOT NULL); `firstName`/`lastName` trimmed, max 50, empty → `null`. `UsersService.updateProfile()`: 409 if the name belongs to another user (own name in another case is fine), 23505 caught for races, returns the updated user. Checked with curl on :3000 (trim, clearing, 409, case change of own name, 400s, extra fields stripped, `{}`). Test users deleted.
- Noticed: `RegisterDto.name` has no min 2, while the frontend requires it — added to TODO.

### 2026-11-10
- Started `POST /contact` for the new frontend contact form. Added `ContactDto` (`name` 2–100, `email`, `subject` 3–150, `message` 10–2000, all trimmed) and `ContactModule`. For now the endpoint only validates and returns `{ message }`; email is the next step. Checked with curl: valid body → 200, spaces-only / too long / bad email / empty body → 400.
- Moved `@Trim()` to `src/common/transforms/trim.transform.ts` (rename is staged in git) and updated the auth DTO imports.
- Frontend added `.trim()` to the contact schema. Agreed on `name` max 100 for both sides.
- Wired the contact email: `ContactService` → `MailService.sendContactMessage()`, template `contact.hbs`, subject `[Contact] <subject>`, `from` = `SMTP_FROM` (not the sender, for SPF/DKIM), `replyTo` = sender. No copy to the sender (would let anyone send mail from our server to any address). `CONTACT_EMAIL` is required (`getOrThrow`, checked: the app fails to start without it); added to `.env` (`contact@boilerplate.com`) and `setup.js` (defaults to `SMTP_FROM`). Test request → 200, but it took **13.5s** because the response waits for SMTP (next step).
- Contact: chose option C — save to new table `contact_messages` first (entity `ContactMessage`, created by `synchronize`), then send the email in background; `sentAt` is filled on success, stays NULL on SMTP error. Response now ~0.03s. Checked both: normal send fills `sentAt`, broken SMTP leaves the row with NULL. Test rows are still in `contact_messages` (ids 1–6).
- Added nodemailer timeouts in `mail.module.ts` (all emails): `connectionTimeout` 3s, `greetingTimeout` 10s, `socketTimeout` 30s. nodemailer 9 tries every IP of `SMTP_HOST` in turn with the full `connectionTimeout` (Mailtrap has 6 IPs): with 10s the error came after 70s, with 3s after ~28s. Without timeouts it hangs for many minutes. Normal send still works.
- Rate limiting: `@nestjs/throttler` (installed by the user), global guard with 100/min per IP per route, stricter `@Throttle()` on auth routes and `/contact` (values in DEVELOPMENT.md → Rate limiting). 429 message replaced with a readable one. Added `TRUST_PROXY` (`main.ts` → `app.set('trust proxy', n)`), `.env` = 0, `setup.js` asks for the number of proxies (Cloudflare / nginx). Checked on :3000: `GET /` 100×200 then 429; `/contact` 5×400 then 429 with `Retry-After: 600`; `refresh` not affected. Frontend shows a message on 429. Counters are in memory (Redis later, with the email queue).

### 2026-11-09
- Server failed to start with `EADDRINUSE :3000`. Cause: an old `npm run start:dev` from 2026-10-29 had been suspended with Ctrl+Z and was still holding the port. Stopped those processes.
- Verification emails were not being sent: Mailtrap port 587 is unreachable from the current network (`ETIMEDOUT`), while 2525 works (checked with `nodemailer.verify()`, login succeeds). Set `SMTP_PORT=2525` in `.env`. ⚠️ `scripts/setup.js` defaults to 587 and will overwrite `.env`.

### 2026-10-17
- Разобрали запуск: `npm run start:dev`, другой порт через `PORT=4000 npm run start:dev`.
- Создали `DEVELOPMENT.md` и `PLAN.md`. При аудите кода нашли проблемы, они записаны в TODO (P1–P3).
- Добавили `ForgotPasswordDto`, `ResetPasswordDto` и `VerifyEmailDto` в `auth/dto/` и подключили их в `AuthController`. Невалидные тела теперь получают 400 (проверено через curl). `userId` должен приходить числом. Фронт подтвердил, что уже шлёт его числом и лишних полей не отправляет.
- Включили в глобальном `ValidationPipe` `whitelist: true` (вырезает поля без декораторов) и `transform: true` (тело становится экземпляром DTO-класса). Проверили прямым вызовом pipe и через curl.
- Решили, что `name` — уникальный никнейм, и сделали `name` и `email` регистронезависимыми через Postgres `citext`. Локальная база переведена вручную через `ALTER TABLE` (перед этим сделан бэкап, данные сверены со снимком). Добавили `UsersService.findByName`, в `register` — проверку имени (409) и перехват `23505` на случай одновременной регистрации, а в DTO — `@Trim()` для `name` и `email`. Через curl проверены регистр, пробелы, гонка, `me` и `refresh`. Тестовых пользователей удалили, база совпадает со снимком «до».
- `resetPassword` теперь удаляет все сессии пользователя. Проверено: после сброса 2 сессии превратились в 0, старый refresh даёт 401, старый пароль — 401, новый — 200, повторное использование токена — 401.
- `settings.seed` пропускает создание, если запись уже есть. Проверено двойным запуском, запись одна. Созданную запись удалили, чтобы вернуть базу в исходное состояние.
- ⚠️ В локальной базе **нет admin и нет записи settings** (0 строк). Чтобы их создать, нужно запустить `npm run seed`: он спросит данные admin в терминале.

### 2026-09-24
- Письмо о верификации при регистрации отправляется в фоне (`79a736c`).
- Обновлён `setup.js` (`f868007`).

### 2026-09-18
- Обновлён шаблон письма с кодом верификации (`34b8a60`).

### 2026-09-11
- Авторизация по ролям: `RolesGuard` и `@Roles` (`de71212`).
- Верификация email ссылкой и кодом (`4b420b4`).
