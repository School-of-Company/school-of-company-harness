# Project Structure

## Layout

Group by feature, not by kind. A `routers/`, `models/`, `schemas/` split scatters one change across four
directories; a feature package keeps it in one.

```
app/
  main.py            # FastAPI(lifespan=...), include_router, exception handlers — nothing else
  config.py          # Settings(BaseSettings) + get_settings()
  database.py        # engine, session factory, get_session dependency
  exceptions.py      # domain exceptions + their handlers (if the project maps them globally)
  users/
    router.py        # APIRouter(prefix="/users", tags=["users"])
    service.py       # business logic; takes a session and schemas, returns models or schemas
    schemas.py       # UserCreate, UserUpdate, UserResponse
    models.py        # ORM model (only if this feature owns tables)
    dependencies.py  # get_user_service, valid_user_id … (only if the feature has its own)
tests/
  conftest.py        # app/client fixtures, dependency overrides
  users/test_router.py
```

The package root may be `app/`, `src/<name>/`, or the project name — keep whatever the project uses. If the
project is already organized by kind, follow it rather than restructuring as a side effect.

## Naming

- Modules and functions `snake_case`, classes `PascalCase`, constants `UPPER_SNAKE`.
- Schemas name their direction: `<Entity>Create`, `<Entity>Update`, `<Entity>Response`. A list response with
  paging metadata is `<Entity>ListResponse`.
- Dependencies are `get_<thing>` when they provide something, `valid_<thing>` when they load-and-check
  (`valid_user_id` returns the user or raises 404).
- Path operation functions are verbs on the resource: `create_user`, `list_users`, `get_user`.

## Router Registration

```python
# users/router.py
router = APIRouter(prefix="/users", tags=["users"])

@router.post("", status_code=status.HTTP_201_CREATED)
def create_user(body: UserCreate, service: UserServiceDep) -> UserResponse:
    return service.create(body)

# main.py
app = FastAPI(lifespan=lifespan)
app.include_router(users.router)
```

- The prefix lives on the router, not repeated in every decorator.
- Set `status_code` for anything that isn't 200 (`201` create, `204` delete).
- A shared prefix such as `/api/v1` goes on `include_router` in `main.py` or a parent router, once.

## Service Layer

The service holds the business rules and owns the transaction boundary for its operation. It receives its
collaborators (session, other services, clients) through its constructor or arguments — never imports a
global session. A plain class or module of functions is fine; don't add an abstract base with one
implementation.
