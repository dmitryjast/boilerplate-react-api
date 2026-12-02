# DEVELOPMENT

Как устроен проект. Этот файл обновляется только при изменении архитектуры. Текущие задачи и лог сессий лежат в [PLAN.md](./PLAN.md).

## Назначение

Бэкенд-бойлерплейт (API) для React-фронтенда: аутентификация, роли, email-рассылки, глобальные настройки сайта. Фронтенд — отдельный проект (по умолчанию `http://localhost:5173`).

## Стек

| Слой | Технология |
|---|---|
| Runtime | Node.js 20 |
| Фреймворк | NestJS 11 (platform-express) |
| Язык | TypeScript 5 |
| БД | PostgreSQL 16 (локально через `brew services`) |
| ORM | TypeORM 0.3 (`synchronize`, миграций нет) |
| Аутентификация | Passport (`passport-jwt`), `@nestjs/jwt`, bcrypt |
| Валидация | class-validator + class-transformer (глобальный `ValidationPipe`) |
| Почта | `@nestjs-modules/mailer` + nodemailer + Handlebars-шаблоны |
| Тесты | Jest (unit `*.spec.ts`, e2e в `test/`) |
| Линт/формат | ESLint 9 + Prettier |

## Запуск

```bash
brew services start postgresql@16   # поднять БД
npm install
npm run setup        # интерактивно создаёт .env и запускает сиды
npm run start:dev    # dev-сервер с watch; TypeORM сам создаёт таблицы
PORT=4000 npm run start:dev   # запуск на другом порту (env важнее .env)
npm run seed         # сиды отдельно
```

Продакшен: `npm run build && npm run start:prod` с `NODE_ENV=prod`.

## Структура

```
scripts/
  setup.js               # интерактивная генерация .env и запуск сидов
  seeds/
    index.ts             # поднимает Nest application context и вызывает сиды
    admin.seed.ts        # создаёт admin, если его нет (спрашивает данные в терминале)
    settings.seed.ts     # создаёт запись настроек, если её нет
src/
  main.ts                # bootstrap: CORS, ValidationPipe, cookie-parser, ClassSerializerInterceptor
  app.module.ts          # ConfigModule (global), TypeORM, подключение модулей
  common/
    transforms/          # @Trim() and other shared class-transformer decorators
    pipes/               # ParseIdPipe (route :id → positive int4, else 400)
  modules/
    auth/
      auth.controller.ts / auth.service.ts   # все auth-роуты и логика
      dto/                                   # LoginDto, RegisterDto
      guards/            # JwtGuard ('jwt'), RefreshGuard ('jwt-refresh')
      strategies/        # JwtStrategy (Bearer, loads the user from the DB), RefreshStrategy (cookie refreshToken)
      permissions/       # ROLE_PERMISSIONS map, @RequirePermissions(...), PermissionsGuard
      email-verification/  # сущность + сервис токенов/кодов верификации
      password-resets/     # сущность + сервис токенов сброса пароля
    users/               # User entity, UsersService, /users/me routes; email-change/ (EmailChange entity + EmailChangeService)
    sessions/            # сущность Session (хэши refresh-токенов), SessionsService
    settings/            # сущность Settings, SettingsService (контроллер пока пустой)
    mail/                # MailService + templates/*.hbs
    storage/             # FileStorage (abstract) + LocalFileStorage → uploads/; fileUrl(key) builds public URLs
    contact/             # POST /contact: contact form (ContactDto)
    notifications/       # optional email prefs (/users/me/notifications), unsubscribe links + one-click, sendOptional()
test/                    # e2e
```

Модули следуют стандартной схеме Nest: `*.module.ts`, `*.service.ts`, `*.controller.ts`, `*.entity.ts`. Новые модули генерируются через `nest generate module|service|controller modules/<name>`.

## Архитектурные решения

### Аутентификация
- **Access token** — JWT на **15 минут**, payload `{ userId, type: 'access' }` (tokens issued before 2026-12-02 also carry `email` / `role`, ignored). `JwtStrategy` loads the user by id on every request and sets `req.user = { userId, email, role }` (`AuthUser`) from the DB: a role change or a deleted account applies on the next request (deleted → 401). Отдаётся в теле ответа, фронт шлёт его в `Authorization: Bearer <token>`.
- **Refresh token** — JWT на **30 дней**, payload `{ userId, jti, type: 'refresh' }`. Хранится только в **httpOnly cookie** `refreshToken` (`sameSite: lax`, `secure` при `NODE_ENV=prod`).
- Каждый логин создаёт запись в `sessions` с **bcrypt-хэшем** refresh-токена, так что у пользователя может быть несколько устройств.
- `/auth/refresh` делает **ротацию**: ищет сессию, сравнивая токен со всеми сессиями пользователя, удаляет её и выдаёт новую пару токенов.
- `/auth/logout` ends only this browser's session (found by the refresh cookie via `SessionsService.findByRefreshToken`, bcrypt over the user's sessions) and clears the cookie. `DELETE /auth/sessions` ends all others; if the current session can't be identified it ends all and issues a fresh session + cookie (`AuthService.startFreshSession`, also used by change-password). Expired sessions of the user are deleted on every new session (`saveSession`). No sessions list (decided with the user).
- Token `type`: `JwtStrategy` accepts only `access`, `RefreshStrategy` only `refresh` (and, until 2026-12-31, legacy refresh tokens without `type`). Without it a 30-day refresh token worked as a Bearer access token (fixed 2026-12-01).
- Оба токена подписаны одним `JWT_SECRET`. Сроки жизни зашиты в `AuthService.generateTokens`, а `JWT_EXPIRES_IN` из `.env` перекрывается.

### Roles and permissions
- Platform roles (`UserRole`): `admin`, `moderator`, `user` (default `user`). Team / workspace roles are a separate future feature, not global roles.
- Code checks **permissions**, never role names. The only place that maps roles to permissions is `ROLE_PERMISSIONS` in `auth/permissions/permissions.ts`; a new role or permission is added there (plus the `Permission` union type). Names are `resource.action`: `users.read`, `users.update`, `users.role`, `users.delete`, `users.support` (help actions: resend verification, sign out everywhere, etc.), `settings.manage` (site settings; endpoints not built yet). All of them are admin only; `moderator` has no permissions yet (it gets its own when there is something to moderate).
- Protecting a route (handler or whole controller), used instead of `@UseGuards(JwtGuard)`:
  ```ts
  @RequirePermissions('users.read')
  ```
  It applies `JwtGuard` + `PermissionsGuard`: 401 without a valid token, 403 `"You don't have permission to do this."` unless the role has **every** listed permission.
- The role is read from the DB on each request (see «Аутентификация»), so promotion / demotion applies at once.
- `GET /auth/me` returns `permissions: string[]` for the frontend's menus and buttons; the API re-checks on every request.
- Admin routes on `/users/:id` are declared **after** the `/users/me` routes in `UsersController`: Express matches in declaration order, `:id` first would catch `me`. Admin responses use explicit column lists (`USER_LIST_COLUMNS` / `USER_DETAIL_COLUMNS` in `UsersService`), never the whole entity.
- Admin actions (role change, manual verify / unverify, delete) are logged with Nest `Logger` (`User X … by user Y`); no audit table yet.
- Safety rules live in `UsersService.changeRole(actorId, targetId, role)`: no changing your own role (403), the last admin can't be demoted (403). `assertAnotherAdminExists()` locks the admin rows (`SELECT … FOR UPDATE`) inside the transaction, so two concurrent demotions can't leave zero admins; reuse it for deleting another admin. Admins still can't delete their own account (`DELETE /users/me` → 403).

### Email-верификация и сброс пароля
- Способ верификации задаётся в `EMAIL_VERIFICATION_METHOD`: `link` (по умолчанию) или `code`.
  - `link`: 32-байтный hex-токен, ссылка `FRONTEND_URL/verify-email?token=…&userId=…`.
  - `code`: 6 hex-символов в верхнем регистре.
- Change password while logged in (`AuthService.changePassword`): like reset, it cancels a pending email change. "Log out other devices" is done by deleting **all** sessions and issuing a new session + cookie to the current device (no need to identify the current session; its old refresh token dies too).
- Refresh tokens contain a random `jti` (otherwise two tokens issued to one user in the same second are identical and sessions can't be told apart).
- Сброс пароля: токен, ссылка `FRONTEND_URL/reset-password?token=…&userId=…`. После успешного сброса удаляются **все сессии** пользователя: старые refresh-токены перестают работать, и нужно войти заново.
- Все токены и коды хранятся **в виде bcrypt-хэшей**, живут **1 час**, на пользователя одна активная запись (старая удаляется при создании новой).
- SMTP timeouts (`mail.module.ts`): connect 3s, greeting 10s, idle 30s. nodemailer tries each IP of `SMTP_HOST` with the full connect timeout, so the worst case is about (number of IPs × 3s) — ~28s on Mailtrap.
- Письмо о верификации при регистрации отправляется в фоне, ответ его не ждёт (ошибка только логируется). `forgot-password` письмо ждёт.
- `forgot-password` всегда отвечает одинаково, чтобы по ответу нельзя было узнать, существует ли email.
- Верификация ставит `users.verifiedAt`. Доступ для неверифицированных пока **не ограничен**.
- Email change (`EmailChangeService`, table `email_changes`): `POST /users/me/email` checks the current password and saves a pending change (one per user, `userId` unique; a new request replaces the old one). The link `FRONTEND_URL/confirm-email-change?token=…&userId=…` goes to the **new** address, a notice without the link to the **old** one. `POST /auth/confirm-email-change` sets `email` + `verifiedAt`, deletes the pending row and notifies the old address. All emails are sent in background. The email stays unchanged until confirmed. Confirm takes `logoutOtherDevices` (default `true`): ends all other sessions, keeping the confirming browser's session if its refresh cookie matches (`SessionsService.deleteAllExcept`). The notice to the old address has an "It wasn't me" link with a separate `cancelToken` → `POST /auth/cancel-email-change` deletes the pending change and **all** sessions. `reset-password` also deletes a pending email change. Errors are 400, never 401 (the frontend treats 401 as an expired session). Sessions are kept; the `email` claim in an old access token is stale for ≤15 min, but nothing reads it.
- `/auth/me` and `PATCH /users/me` add `pendingEmail` (not expired pending change or `null`) via `EmailChangeService.withPendingEmail()`, which uses `Object.assign` to keep the `User` instance so `@Exclude()` on `password` still works.

### Сериализация и валидация
- `ClassSerializerInterceptor` глобально применяет `@Exclude()`, поэтому `User.password` не попадает в ответы, если возвращать сущность.
- У `email` и `name` в auth-DTO обрезаются пробелы по краям декоратором `@Trim()` из `common/transforms/trim.transform.ts`. Он срабатывает до валидации. Shared helpers used by several modules go in `src/common/`.
- `ValidationPipe` глобальный, с `whitelist: true` и `transform: true`. Поля без декораторов class-validator молча вырезаются, а тело приходит в контроллер экземпляром DTO-класса. Валидация работает только там, где тело описано DTO-классом в `dto/`, поэтому каждое новое тело запроса описывать DTO-классом, а не инлайн-типом. Каждое поле DTO должно иметь хотя бы один декоратор, иначе `whitelist` его вырежет.

### Rate limiting

- `@nestjs/throttler`, global `ThrottlerGuard` (`APP_GUARD` in `app.module.ts`). Default: 100 requests per minute per IP **for each route separately**.
- Stricter limits via `@Throttle()` on routes: `login` 10/15 min, `register` 5/hour, `forgot-password` 3/15 min, `send-verification` 3/15 min, `verify-email` 10/15 min, `reset-password` 10/15 min, `contact` 5/10 min. `refresh`, `me`, `logout` use only the default.
- Over the limit: `429` with `{ message: 'Too many requests. Please try again later.' }` and a `Retry-After` header (seconds).
- The limit is checked before validation, so invalid requests count too.
- Counters live in server memory: they reset on restart and are not shared between several instances. Move them to Redis together with the email queue (see PLAN).
- `TRUST_PROXY` — number of proxies in front of the API (Cloudflare or nginx = 1, Cloudflare + nginx = 2). Without it, behind a proxy all users share the proxy's IP and one limit. Never set it higher than the real count: clients could then fake their IP via `X-Forwarded-For`.

### CORS
Разрешены запросы без `origin`, с `FRONTEND_URL` и с любого `http://localhost:<port>`. `credentials: true`, иначе cookie не передаются.

### База данных
- `synchronize: true` везде, кроме `NODE_ENV=prod`. Схема берётся из сущностей, миграций нет.
- Сущности подхватываются по маске `**/*.entity{.ts,.js}`.
- User pictures (`UserPictureService`): multer keeps the upload in memory (2 MB, 1 file, 0 fields). `sharp` checks the type by content (jpeg/png/webp; `limitInputPixels` 40 MP against decompression bombs), auto-rotates, crops to 256×256 and re-encodes to WebP — only the re-encoded image is stored, so no metadata or hidden payload survives. Random UUID name per upload, the old file is deleted (best effort), also on account deletion.
- Files go through the `FileStorage` abstract class (`storage/`), bound to `LocalFileStorage` in `StorageModule` — swap that one line to move to S3. `LocalFileStorage` writes to `<cwd>/uploads` (gitignored), never overwrites (`wx`) and refuses keys that resolve outside the folder.
- `users.userPicture` holds the storage **key**, not a URL; `@Transform` on the entity turns it into `fileUrl(key)` = `PUBLIC_URL/uploads/<key>` in responses (values that already start with `http` are passed through).
- `/uploads` is served by `useStaticAssets` in `main.ts`: public (unguessable names instead of auth, `<img>` can't send a token), no index/dotfiles, headers `nosniff`, `CSP default-src 'none'`, `CORP cross-origin`, `max-age=1y, immutable`. In prod, the `uploads/` folder must be on persistent storage (a Docker volume) and backed up.
- Email notifications (`notifications/`): transactional emails (verification, password, email change, account deleted…) always go through `MailService`. **Optional** emails (categories in `notification-categories.ts`: `productUpdates`, `tips`) must go through `NotificationsService.sendOptional()`: it checks `users.notificationPrefs` (jsonb, missing key = off, opt-in by GDPR), adds `unsubscribeUrl` to the context and `List-Unsubscribe` / `List-Unsubscribe-Post` headers (RFC 8058), and throws if the template doesn't contain `{{unsubscribeUrl}}`. New category = add to `NOTIFICATION_CATEGORIES` + `UpdateNotificationsDto`.
- Unsubscribe token: `base64url({u, c}).HMAC-SHA256`, key derived from `JWT_SECRET` + `'unsubscribe-token-v1'` (changing `JWT_SECRET` breaks links in sent emails), no expiry, compared with `timingSafeEqual`. One-click endpoint has `@SkipThrottle()` (mail providers POST from shared IPs).
- Own account deletion (`UsersService.deleteAccount`) is a hard delete: relies on `ON DELETE CASCADE` of every child table, so any new table with `userId` must have `onDelete: 'CASCADE'` too. Admins can't delete themselves (403).
- Таблицы: `users`, `sessions`, `email_verifications`, `password_resets`, `email_changes`, `settings`, `contact_messages`. У дочерних таблиц `ON DELETE CASCADE` на `users`.
- `users.name` и `users.email` имеют тип **`citext`** (расширение Postgres, TypeORM ставит его сам). Значение хранится в исходном регистре (`IvanPetrov`), а сравнение и уникальность работают без учёта регистра. Поэтому `findByEmail` и `findByName` регистронезависимы без изменений в запросах. `name` — уникальный никнейм, настоящее имя хранится в `firstName` и `lastName`.
- ⚠️ **Тип колонки не менять через `synchronize`**: TypeORM удаляет колонку и создаёт её заново, и данные теряются. Тип меняется вручную через `ALTER TABLE … ALTER COLUMN … TYPE …`, после чего правится сущность. Для новой базы ничего делать не нужно, `synchronize` сразу создаст `citext`. Для существующей базы (и для прода, где `synchronize` выключен):
  ```sql
  CREATE EXTENSION IF NOT EXISTS citext;
  ALTER TABLE users ALTER COLUMN name TYPE citext, ALTER COLUMN email TYPE citext;
  ```

## API

Базовый URL: `http://localhost:${PORT}`, глобального префикса нет.

| Метод | Роут | Guard | Тело | Ответ |
|---|---|---|---|---|
| GET | `/` | — | — | `Hello World!` |
| POST | `/auth/register` | — | `{ name, email, password(min 8) }` | `{ accessToken }` + cookie. 409, если имя или email заняты (без учёта регистра) |
| POST | `/auth/login` | — | `{ email, password }` | `{ accessToken }` + cookie |
| POST | `/auth/refresh` | RefreshGuard (cookie) | — | `{ accessToken }` + новый cookie |
| POST | `/auth/logout` | JwtGuard | — (refresh cookie) | `{ message }`, ends only this browser's session, cookie cleared |
| DELETE | `/auth/sessions` | JwtGuard | — (refresh cookie) | `{ message: 'Other sessions ended.' }`; new cookie if the current session couldn't be identified. 10 / 15 min |
| GET | `/auth/me` | JwtGuard | — | `User` без пароля + `pendingEmail` (string or null) + `permissions` (string[], from the role) |
| POST | `/auth/forgot-password` | — | `{ email }` | `{ message }` |
| POST | `/auth/reset-password` | — | `{ userId, token, newPassword }` | `{ message }` |
| POST | `/auth/send-verification` | JwtGuard | — | `{ message }` |
| POST | `/auth/verify-email` | — | `{ userId, tokenOrCode }` | `{ message }` |
| POST | `/auth/change-password` | JwtGuard | `{ currentPassword, newPassword(min 8), logoutOtherDevices?(default true) }` | `{ message: 'Password changed.' }`. With `logoutOtherDevices` all sessions are deleted and this device gets a new one (new refresh cookie). Cancels a pending email change, notice email with a link to `/forgot`. 400 wrong / same password. 10 / 15 min |
| POST | `/auth/confirm-email-change` | — | `{ userId, token, logoutOtherDevices?(default true) }` | `{ message: 'Email changed.' }`. 400 invalid/expired/none, 409 email taken meanwhile (pending change is dropped). 10 / 15 min |
| POST | `/auth/cancel-email-change` | — | `{ userId, token }` (cancel token from the old-email notice) | `{ message }`; deletes the pending change and all sessions. 400 invalid/used. 10 / 15 min |
| GET | `/users?page=&limit=&search=&sort=` | `users.read` (admin) | — | `{ items, total, page, limit }`, `total` = matches. `page` int 1–1 000 000 (default 1), `limit` int 1–100 (default 20); past the end → `items: []`. `search` (trimmed, ≤100): case-insensitive contains on name / email / firstName / lastName / "first last", `% _ \` literal. `sort` (default `-createdAt`): `[-]createdAt`, `[-]name` (display name: "first last" or username, lower), `[-]verified` (nulls first / last), `[-]role` (admin→moderator→user, then `createdAt DESC`); always `id` last. Invalid → 400. Item = only `id, name, email, firstName, lastName, userPicture (URL), userRole, verifiedAt, createdAt`. Later: `role`, `verified` filters |
| GET | `/users/:id` | `users.read` (admin) | — | User with the list fields + `updatedAt`. `:id` → `ParseIdPipe` (int 1…2^31−1, else 400), 404 unknown |
| PATCH | `/users/:id` | `users.update` (admin) | same as `PATCH /users/me` (`UpdateUserDto`) | Same user fields. 409 name taken |
| PATCH | `/users/:id/role` | `users.role` (admin) | `{ role }` | Same user fields. 403 own role / last admin, 400 invalid role. Logged |
| DELETE | `/users/:id` | `users.delete` (admin) | — | `{ message: 'User deleted.' }`. 403 own id / last admin (admin rows locked like `changeRole`). CASCADE cleanup + picture file deleted, `account-deleted-by-admin.hbs` notice (link to `/contact`) after commit in background. Logged |
| DELETE | `/users/:id/verify` | `users.support` (admin) | — | Same user fields with `verifiedAt: null`; already unverified → 200, no write. Sessions / pending email change untouched, no email. Logged |
| POST | `/users/:id/verify` | `users.support` (admin) | — | Same user fields. Sets `verifiedAt` (kept if already set) and deletes pending verification tokens/codes. Logged |
| PATCH | `/users/me` | JwtGuard | `{ name?(min 2), firstName?(max 50), lastName?(max 50) }`, all trimmed; only sent fields change, `""` in first/last name → `null`; `name: null` → 400; other fields stripped | Updated `User` (same as `/auth/me`). 409 if `name` is taken by another user (case-insensitive) |
| DELETE | `/users/me` | JwtGuard | `{ currentPassword }` | `{ message: 'Account deleted.' }`, refresh cookie cleared, notice email in background. Hard delete, children go by CASCADE. 400 wrong password, 403 admin. 10 / 15 min |
| POST | `/users/me/picture` | JwtGuard | multipart, one file `picture` (JPG/PNG/WebP, ≤2 MB, ≤40 MP) | Updated `User`, `userPicture` = full URL. 400 bad/unsupported/corrupted/too many pixels/no file, 413 over 2 MB. 10 / 15 min |
| DELETE | `/users/me/picture` | JwtGuard | — | Updated `User` with `userPicture: null`, 200 also when there was none |
| GET | `/uploads/user-pictures/<uuid>.webp` | — | — | Static file (see «User pictures») |
| GET | `/users/me/notifications` | JwtGuard | — | `{ productUpdates, tips }` (booleans, default false) |
| PATCH | `/users/me/notifications` | JwtGuard | any of `{ productUpdates?, tips? }` booleans | full prefs object; non-boolean → 400 |
| GET | `/notifications/unsubscribe/info?token=` | — | — | `{ category, email: 'j***@domain' }`; 400 invalid |
| POST | `/notifications/unsubscribe` | — | `{ token }` | `{ category, message }`, idempotent; 400 invalid |
| POST | `/notifications/unsubscribe/one-click?token=` | — (no throttle) | `List-Unsubscribe=One-Click` (ignored) | `{}`; 400 invalid. RFC 8058, called by mail clients |
| POST | `/users/me/email` | JwtGuard | `{ newEmail, currentPassword }` | `{ message, pendingEmail }`. 400 wrong password / same email, 409 email taken. 10 / 15 min |
| DELETE | `/users/me/email` | JwtGuard | — | `{ message }`, 200 even if nothing was pending |
| POST | `/contact` | — | `{ name(2–100), email, subject(3–150), message(10–2000) }`, all trimmed | `{ message }` right away. Saves to `contact_messages`, then sends `[Contact] <subject>` to `CONTACT_EMAIL` in background (`replyTo` = sender); `sentAt` is set on success, NULL means not sent |

Controller `/settings` is declared but has no routes yet.

## Переменные окружения

`.env` генерирует `npm run setup`. Файл в `.gitignore`.

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `NODE_ENV` | `dev` | `prod` выключает `synchronize` и включает `secure` для cookie |
| `PORT` | `3000` | порт сервера |
| `DB_HOST` / `DB_PORT` | `localhost` / `5432` | PostgreSQL |
| `DB_NAME` | — | имя БД (создать вручную: `createdb <name>`) |
| `DB_USERNAME` / `DB_PASSWORD` | `postgres` / — | доступ к БД |
| `JWT_SECRET` | генерируется | секрет для подписи обоих токенов |
| `JWT_EXPIRES_IN` | `7d` | по факту перекрывается (см. «Аутентификация») |
| `FRONTEND_URL` | `http://localhost:5173` | CORS и ссылки в письмах |
| `PUBLIC_URL` | `http://localhost:<PORT>` | public URL of this API, used to build links to uploaded files (`userPicture`). Set the real domain in prod |
| `SMTP_HOST` / `SMTP_PORT` | — / `587` | SMTP-сервер |
| `SMTP_USER` / `SMTP_PASSWORD` | — | SMTP-логин (для Gmail нужен app password) |
| `SMTP_FROM` | `SMTP_USER` | отправитель |
| `TRUST_PROXY` | `0` | number of proxies in front of the API, for the real client IP in rate limiting |
| `CONTACT_EMAIL` | `SMTP_FROM` (in `setup.js`) | team address for contact form messages. **Required**: the app does not start without it |
| `EMAIL_VERIFICATION_METHOD` | `link` | `link` или `code` |

## Важные нюансы

- **Порт занят:** `lsof -i :3000`, затем `kill -9 $(lsof -t -i:3000)`.
- **`*.spec.ts` в `.gitignore`.** Тесты лежат только локально и в репозиторий не попадают.
- **Шаблоны писем** читаются из `process.cwd()/src/modules/mail/templates`, а не из `dist`. Поэтому прод нужно запускать из корня проекта, где есть `src/`. Nest при этом копирует `.hbs` в `dist` (`nest-cli.json` → `assets`).
- В `AuthService` и `MailService` часть env читается через `process.env`, а не через `ConfigService`.
- `register` возвращает 409, если имя или email заняты. Если два запроса пришли одновременно, ошибка уникальности из Postgres (`23505`) тоже превращается в 409.
- Юнит-тесты (`*.spec.ts`) — заготовки Nest без моков, и 9 из них падают с «Nest can't resolve dependencies». На них пока нельзя опираться. Real tests: `permissions.guard.spec.ts`, `users.service.change-role.spec.ts`.
- Код проекта не отформатирован Prettier: `eslint` выдаёт сотни ошибок `prettier/prettier` в старых файлах.
- Сиды идемпотентны: `admin.seed` и `settings.seed` пропускают создание, если запись уже есть. Новые сиды писать так же.
- `setup.js` перезаписывает `.env` целиком.
- `.env.example` устарел: в нём нет `NODE_ENV`, `SMTP_*` и `EMAIL_VERIFICATION_METHOD`. Актуальный список — таблица выше.
