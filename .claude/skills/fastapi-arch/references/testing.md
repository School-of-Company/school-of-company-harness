# Test Style

pytest mechanics (fixtures, parametrize, async plugins, commands) are in `python-testing`; this is the
FastAPI layer.

## Unit-Test the Service Directly

Business rules live in the service, so most tests instantiate it with fakes and never touch HTTP:

```python
def test_create_rejects_duplicate_email():
    repo = FakeUserRepository(existing_emails={"a@b.com"})
    service = UserService(repo)

    with pytest.raises(DomainError, match="이미 사용 중인 이메일"):
        service.create(UserCreate(email="a@b.com", name="a", password="12345678"))
```

If the service takes a session directly, use the project's test database setup (an SQLite in-memory engine
or a transaction rolled back per test) rather than mocking the session's query chain.

## Router Tests Through the Client

Test a route when the wiring is what matters — status codes, validation errors, auth, response filtering:

```python
@pytest.fixture
def client():
    app.dependency_overrides[get_user_service] = lambda: FakeUserService()
    app.dependency_overrides[get_current_user] = lambda: User(id=1, email="a@b.com")
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def test_create_user_returns_201_without_password(client):
    res = client.post("/users", json={"email": "a@b.com", "name": "a", "password": "12345678"})
    assert res.status_code == 201
    assert "password" not in res.json()
```

- Override with `app.dependency_overrides[original] = replacement`; the key is the original function object.
  Always `clear()` afterwards or the override leaks into the next test.
- `with TestClient(app)` runs the lifespan; without `with` it doesn't.
- For an async app whose tests are themselves async, use `httpx.AsyncClient(transport=ASGITransport(app=app),
base_url="http://test")` with the async plugin the project already has.

## What to Cover

Branches that carry a decision, not every route:

- validation failure → 422 for a malformed body (one per schema is enough, not per field)
- not found / forbidden / conflict paths
- the response omits fields it must not expose
- an external call failing propagates instead of being swallowed

Skip routes that only forward to a service already tested directly.

## Mocks

Replace only what leaves the process — HTTP clients, message brokers, email, the clock. A unit test never
opens a real network connection. Keep the service and schemas real.
