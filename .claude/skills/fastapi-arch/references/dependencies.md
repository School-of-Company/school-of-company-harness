# Dependencies, Lifespan, Middleware

## Database Session

A session has a lifetime, so it is a `yield` dependency. Match the project's driver — sync shown first,
async after:

```python
# database.py (sync)
engine = create_engine(get_settings().database_url)
SessionLocal = sessionmaker(engine, expire_on_commit=False)

def get_session() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session

SessionDep = Annotated[Session, Depends(get_session)]
```

```python
# database.py (async)
engine = create_async_engine(get_settings().database_url)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)

async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
```

- Commit in the service (or a unit-of-work helper), where the operation's boundary is known — not
  implicitly after every request.
- With a sync session, the endpoints using it are plain `def`. An `async def` endpoint calling a sync session
  blocks the event loop.
- FastAPI caches a dependency per request: two dependencies that both ask for `SessionDep` share one session.

## Services as Dependencies

```python
def get_user_service(session: SessionDep) -> UserService:
    return UserService(session)

UserServiceDep = Annotated[UserService, Depends(get_user_service)]
```

The router asks for the service; the service never constructs its own session. That one seam is what
`dependency_overrides` replaces in tests.

## Load-and-Check Dependencies

Move "fetch or 404" and ownership checks out of the path operation so every route that needs them gets the
same behavior:

```python
def valid_user_id(user_id: int, session: SessionDep) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "사용자를 찾을 수 없습니다.")
    return user
```

## Authentication

- `get_current_user` reads the credential (`OAuth2PasswordBearer`, `HTTPBearer`, an API key header), verifies
  it, and returns the user or raises 401. Routes depend on it; nothing parses tokens inline.
- Role checks are a dependency built on top of it (`require_admin`), applied per route or with
  `dependencies=[Depends(require_admin)]` on a router.
- Verify signatures and expiry with the library the project already uses; never decode a JWT without
  verifying it.

## Lifespan

```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    client = httpx.AsyncClient()
    app.state.http = client
    yield
    await client.aclose()

app = FastAPI(lifespan=lifespan)
```

Use it for resources that live as long as the process (HTTP clients, connection pools, model loading).
`@app.on_event("startup")` is deprecated, and mixing the two means `on_event` handlers silently stop running.

## Middleware vs Dependency

| Need                                                                  | Use                      |
| --------------------------------------------------------------------- | ------------------------ |
| Every request regardless of route (CORS, request ID, timing, gzip)    | Middleware               |
| A route opts in (auth, permissions, pagination, rate limit per route) | Dependency               |
| Translate a domain exception into a response                          | `@app.exception_handler` |

Middleware can't see route parameters or validated bodies and runs even for 404s; a dependency is typed,
testable through overrides, and shows up in OpenAPI.

## Exception Handlers

```python
class DomainError(Exception):
    def __init__(self, message: str, status_code: int):
        self.message, self.status_code = message, status_code

@app.exception_handler(DomainError)
async def handle_domain_error(request: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})
```

Keep one shape for errors (`{"detail": ...}`, which is FastAPI's own). Don't catch exceptions in the router
just to re-raise them as `HTTPException` — map them once here.
