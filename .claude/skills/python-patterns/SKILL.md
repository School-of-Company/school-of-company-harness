---
name: python-patterns
description: Idiomatic Python conventions for writing or reviewing code — type hints, data classes vs Pydantic models, exception handling that keeps the cause, resource management with context managers, asyncio pitfalls, module boundaries, and running the project's own lint, type check and tests. Use when writing, reviewing or refactoring Python, or when typing, errors, async or structure are in question.
allowed-tools: Bash, Read, Glob, Grep, Edit, Write
---

# Python Patterns

Match the project you are in first: read `pyproject.toml` (Python version, dependencies, `[tool.*]`
sections), any `requirements*.txt`, the lock file (`uv.lock`, `poetry.lock`) and a neighbouring module
before applying anything below. If the project already picked a formatter, type checker, HTTP client or
async runtime, use it — don't introduce a second one. Framework specifics live elsewhere (`fastapi-arch`);
pytest practice lives in `python-testing`.

## Types

- Annotate every public function's parameters and return type. Use the syntax the project's minimum
  Python version allows: `list[str]`, `X | None` (3.10+), not `List`/`Optional` in new code on modern
  versions.
- Accept the broadest type you need (`Iterable[str]`, `Mapping[str, int]`, `Sequence`), return a concrete one.
- `Any` is an escape hatch, not a default. A `# type: ignore` needs the error code and a reason
  (`# type: ignore[arg-type]  # third-party stub is wrong`).
- `Protocol` for "anything with these methods" at a boundary; don't add an ABC with one implementation.
- Constants that must not be reassigned are `Final`; a fixed set of choices is an `Enum` or `Literal`, not
  bare strings compared in several places.

## Data

- `@dataclass(frozen=True, slots=True)` for internal value objects; Pydantic models where data crosses a
  trust boundary and needs validation (request bodies, config, external payloads). Don't validate the same
  data twice by wrapping a dataclass in a model.
- Never use a mutable default argument (`def f(items=[])`) — it's shared across calls. Use `None` and create
  inside, or `field(default_factory=list)` in a dataclass.
- Prefer returning a new value over mutating an argument; when a function mutates, its name and docstring
  say so.

## Errors

- Catch the narrowest exception you can handle. **No bare `except:`** and no `except Exception: pass` — a
  bare `except:` even catches `KeyboardInterrupt` and `SystemExit`, and both hide real failures.
- When translating an exception, keep the cause: `raise UserNotFound(user_id) from e`. Never flatten to a
  string and lose the traceback.
- Define domain exceptions as small classes when callers must tell them apart; otherwise use the built-in
  that fits (`ValueError`, `LookupError`, `PermissionError`).
- Log with `logger.exception(...)` inside `except` to keep the traceback; don't log and re-raise the same
  error at every layer.
- `assert` is for invariants during development — it disappears under `python -O`. Validate input with
  an explicit `if ... raise`.

## Resources

- Anything that must be closed (files, connections, locks, temp dirs, HTTP clients) goes in a `with` /
  `async with`. Write `@contextmanager` for your own setup-teardown pairs instead of try/finally at every call
  site.
- Reuse long-lived clients (`httpx.Client`, DB engines) instead of creating one per call.
- Paths are `pathlib.Path`, not string concatenation.

## Async

- Don't call blocking code inside `async def`: `requests`, `time.sleep`, sync DB drivers, heavy CPU. Use
  the async library, or `await asyncio.to_thread(...)` for an unavoidable blocking call.
- A created task must be awaited or kept: `asyncio.create_task(...)` with no reference can be garbage-collected
  mid-flight and its exception is lost. Use `asyncio.TaskGroup` (3.11+) or `gather` and handle the results.
- Set timeouts on network I/O (`asyncio.timeout`, the client's own timeout). A missing timeout is a hang
  waiting to happen.
- Don't mix sync and async versions of the same client in one code path.

## Structure

- Group modules by domain (`users/`, `billing/`), not by kind (`models/`, `utils/`). A `utils.py` that
  grows past a handful of functions is several modules waiting to be named.
- A leading `_` marks module-private names; `__all__` only where the package re-exports an intended API.
- No work at import time beyond definitions — no network calls, no reading config files at module top level
  in library code. Import-time side effects make tests and startup order fragile.
- Avoid circular imports by moving the shared piece down, not by importing inside functions as a habit.
- f-strings for formatting, except in logging calls: `logger.info("처리 완료: %s", item_id)` so the message
  is only built when emitted.

## Before You Finish

Run what the project runs — read its CI workflow, `Makefile`, or `[tool.*]` sections to find out — through
its package manager (`uv run …`, `poetry run …`, or the active venv):

```bash
ruff format --check . && ruff check .     # or black/isort/flake8, whichever the project configures
mypy .                                     # or pyright — only if the project configures one
pytest
```

Fix lint and type findings instead of silencing them; when a suppression is justified, say why next to it.
