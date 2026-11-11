# Server v3 — PostgreSQL, JWT, SDU session (brief for parallel agents)

Worktree `/Users/tileuzhan/vsCode/BYTAN-INF-451/.claude/worktrees/redesign-rewrite`, branch
`codex/redesign-rewrite`. Same rules as `docs/redesign/BRIEF.md`: edit only the files you own,
never run git commit/checkout/stash/reset, no new dependencies (psycopg, alembic, pyjwt,
cryptography are already in the venv), report literal check output.

## What is already done (lead)

- `server/bytan/config.py`: Postgres URL (`BYTAN_DB_URL`, default the local container
  `bytan-v2-db` on 127.0.0.1:55440, db `bytan_v2`), JWT and SDU session settings, `check()`.
- `server/bytan/db.py`: tables `accounts` (+`sdu_id`), `auth_sessions`, `sdu_oauth_states`,
  `sdu_sessions`, `chats`, `messages`. JSONB columns: **always assign a new list/dict**
  (`acc.transcript = [...]`), never mutate in place — JSONB changes are not tracked otherwise.
- `server/migrations/` + `alembic.ini`: revision `0001` = this schema. A model change needs a new
  revision: `cd server && <py> -m alembic revision --autogenerate -m "..."` against the local DB.
- `server/tests/conftest.py`: tests run on Postgres db `bytan_v2_test` (schema rebuilt from the
  migrations once per run, tables truncated per test), fixtures `client`, `signed_in`.
- **Never** touch port 55432 (`restored-postgres`) or 5433 (production tunnel), never read
  `DATABASE_URL`.

Python: `/Users/tileuzhan/vsCode/BYTAN-INF-451/backend/.venv/bin/python`. Tests:
`cd server && env -u DATABASE_URL <py> -m pytest -q -o addopts=""`.

## Shared interfaces (exact names)

```python
# bytan/security.py   (owner: AUTH agent)
ACCESS_COOKIE = "bytan_access"     # JWT, path "/"
REFRESH_COOKIE = "bytan_refresh"   # opaque, path "/api/auth"
@dataclass
class AuthContext:
    account: Account
    session: AuthSession
def current_auth(request: Request, db: Session = Depends(get_db)) -> AuthContext   # 401 otherwise
def current_account(auth: AuthContext = Depends(current_auth)) -> Account
def start_session(response: Response, db: Session, account: Account) -> AuthSession  # sets both cookies, commits
def end_session(request: Request, response: Response, db: Session) -> None
def fail(status: int, error: str, message: str) -> NoReturn
def hash_password(p) / verify_password(p, h)

# bytan/data_source.py   (owner: SDU agent)
def get_catalog(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> Catalog
def get_student(auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> Student
# Email accounts -> the demo catalog (bytan.catalog.catalog()). Accounts with a live SDU session
# -> the live catalog read through the student's SDU token (cached per session). An expired or
# rejected SDU token -> delete the sdu_sessions row and fail(401, "sdu_session_expired", ...).
```

Error codes the frontend relies on: `unauthenticated` (no/invalid session), `token_expired`
(access JWT expired: call `POST /api/auth/refresh`, then retry once), `refresh_invalid`,
`sdu_session_expired` (sign in with SDU again).

## Ownership

| Agent | Owns |
|---|---|
| AUTH (Sonnet) | `bytan/security.py`, `bytan/routes/auth.py`, `tests/test_auth.py`, `tests/test_jwt.py` |
| SDU (Sonnet) | `bytan/sdu_crypto.py`, `bytan/sdu_platform.py`, `bytan/sdu_live.py`, `bytan/data_source.py`, `bytan/routes/sdu.py`, `tests/test_sdu*.py`, `tests/test_data_source.py` |
| PORT (Haiku) | `bytan/routes/{me,courses,plan,chats}.py`, `bytan/assistant/*.py`, `tests/test_{me_courses,plan_routes,chats,assistant,review_fixes}*.py`, `tests/test_domain_*.py` |
| FRONT (Haiku) | `frontend/src/api/http.ts`, `frontend/src/features/auth/**` (incl. AuthProvider), tests next to them |
