# API Handoff

Shared task list between the **frontend** agent (`../boilerplate-react`) and the **backend** agent (this repo).

## How it works

- One section per task. The requesting side writes **Request**, the other side writes **Response**.
- Status: `requested` → `in progress` → `done` (or `needs changes`, with a note what to fix).
- The user tells the other agent "there is a new task / update in `API_HANDOFF.md`".
- When the requesting side has integrated a `done` task, it removes the section and leaves a short note in its own `PLAN.md`.
- Frontend → backend requests and backend → frontend requests use the same format.

---

_No open tasks._
