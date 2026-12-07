---
name: fastapi-arch
description: Architecture reference for FastAPI (Python) projects — feature-based layout, thin routers, Pydantic schemas for every request and response, dependency injection with Depends (DB session, auth, services), pydantic-settings for config, async vs sync endpoints, exception handling, lifespan, logging, and tests with dependency_overrides. Use when creating or modifying FastAPI routers, services, schemas, dependencies, or their tests.
---

# FastAPI Architecture

## Applies To

FastAPI (Python). **Check before using any of it** — items are picked by hand on a dashboard, and
architecture skills for one framework have landed in repos built on another:

```bash
ls pyproject.toml requirements*.txt uv.lock poetry.lock build.gradle.kts package.json 2>/dev/null
grep -il 'fastapi' pyproject.toml requirements*.txt 2>/dev/null
```

If the project is Spring, use `kotlin-spring-arch` or `java-spring-arch`; if it's NestJS, use `nestjs-arch`.
When it's Python without FastAPI (Django, Flask, a plain library), say so rather than applying the
router/`Depends` patterns below — they are FastAPI's DI system, not general Python advice. General Python
idioms live in `python-patterns`, pytest practice in `python-testing`.

**Follow what the project already chose.** Read `pyproject.toml` and one existing feature before writing:
the ORM (SQLAlchemy, SQLModel, Tortoise, none), sync or async driver, Pydantic major version, package
manager (uv, poetry, pip) and lint config. Don't introduce a second one of any of these.

## Rules

- **Structure** — one package per feature (`users/`, `orders/`) holding `router.py`, `service.py`,
  `schemas.py`, `dependencies.py`, and `models.py` if it owns tables. Cross-cutting setup (`config.py`,
  `database.py`, `main.py`) sits at the app root. Match the existing layout if the project already has one.
- **Routers** — bind, validate and delegate, nothing else. One `APIRouter` per feature with its `prefix` and
  `tags`; `main.py` only calls `include_router`. No queries or business rules in a path operation.
- **Schemas** — every request body and response is a Pydantic model. Separate models per direction
  (`UserCreate`, `UserUpdate`, `UserResponse`); never accept or return the ORM model itself. Declare
  `response_model` (or a return annotation) so the response is filtered — that is what keeps a password hash
  out of the JSON.
- **Validation** — request shape via Pydantic (types, `Field` constraints, validators); business rules raise
  from the service. Don't re-check in the router what the schema already guarantees.
- **Dependencies** — inject with `Depends`: DB session, current user, settings, services. A resource with a
  lifetime (session, client) is a `yield` dependency so cleanup runs even on error. Use `Annotated` aliases
  (`SessionDep = Annotated[Session, Depends(get_session)]`) instead of repeating `Depends(...)` defaults.
- **Config** — `pydantic-settings` `BaseSettings`, created once and provided through a cached dependency
  (`@lru_cache` on `get_settings`). Never read `os.environ` from a service or router.
- **Async** — `async def` only when everything it awaits is async. A blocking call (sync DB driver,
  `requests`, file I/O, heavy CPU) inside `async def` stalls the whole event loop; make the endpoint a plain
  `def` (FastAPI runs it in a threadpool) or use the async client.
- **Errors** — raise `HTTPException` for client errors, or a domain exception mapped once by an
  `@app.exception_handler`. Korean `detail` messages. No response envelope — return the response model
  as-is (see `api-design`).
- **Lifespan** — startup/shutdown work (pools, clients) goes in a `lifespan` context manager passed to
  `FastAPI(lifespan=...)`, not the deprecated `@app.on_event`.
- **Middleware vs dependency** — middleware for things every request needs regardless of route (CORS,
  request ID, timing); a dependency for anything a route can opt into (auth, permissions, pagination).
- **Logging** — `logger = logging.getLogger(__name__)` per module; Korean messages; `logger.exception(...)`
  inside `except` so the traceback is kept, never an f-string of the error alone.
- **Tests** — replace dependencies with `app.dependency_overrides`, not by patching module globals; cover
  decision branches, not every route.

## Reference

| Topic                                             | Reference                                                     | Load when                             |
| ------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------- |
| Directory layout, naming, router registration     | `.agents/skills/fastapi-arch/references/project-structure.md` | Creating a feature or router          |
| Pydantic schemas, `response_model`, settings      | `.agents/skills/fastapi-arch/references/schemas-config.md`    | Adding an endpoint or config value    |
| `Depends`, DB session, auth, lifespan, middleware | `.agents/skills/fastapi-arch/references/dependencies.md`      | Adding a dependency, auth, or startup |
| Test client, `dependency_overrides`, coverage     | `.agents/skills/fastapi-arch/references/testing.md`           | Writing or fixing tests               |
