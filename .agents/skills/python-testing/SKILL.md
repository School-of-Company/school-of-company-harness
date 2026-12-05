---
name: python-testing
description: Write and run Python tests with pytest — where tests and conftest.py go, fixtures, parametrize, asserting exceptions, async tests, temporary files and monkeypatch, what to fake, and the run commands. Use when adding or fixing tests in a Python project, or running pytest and coverage.
allowed-tools: Bash, Read, Glob, Grep, Edit, Write
---

# Python Testing

Language-neutral practice lives in `write-test` (what deserves a test, what to fake) and `tdd` (test-first);
this is the Python-specific layer: where tests go, the pytest idioms, and the commands. Framework-specific
test wiring (FastAPI's `dependency_overrides`) is in that framework's skill.

## Step 1 — Match the Project

```bash
grep -nA20 '\[tool.pytest' pyproject.toml 2>/dev/null; ls pytest.ini setup.cfg tox.ini 2>/dev/null
grep -iE 'pytest|anyio|hypothesis|factory|faker|freezegun|respx|responses' pyproject.toml requirements*.txt 2>/dev/null
ls tests/ 2>/dev/null; find . -name conftest.py -not -path './.venv/*' | head
ls uv.lock poetry.lock 2>/dev/null          # decides the run prefix: uv run / poetry run / active venv
```

Use the test tools the project already depends on. If it has `unittest.TestCase` tests and no pytest, write
`unittest` tests. Don't add `pytest-mock`, `hypothesis` or `factory_boy` to a project that has none unless the
test truly needs it — `monkeypatch` and a hand-written fake cover most cases.

## Step 2 — Put the Test in the Right Place

- Follow the existing layout: usually `tests/` mirroring the package (`tests/users/test_service.py` for
  `app/users/service.py`); some projects keep `test_*.py` beside the code.
- Files `test_*.py`, functions `test_*`, classes `Test*` without `__init__` — or whatever `python_files` /
  `testpaths` the config sets.
- Shared fixtures go in the nearest `conftest.py` that covers every test using them; pytest finds them
  without imports. Don't import fixtures from another test module.

## Step 3 — Write It

- Name tests for the behavior: `test_rejects_empty_email`, not `test_validate_2`.
- Plain `assert` — pytest rewrites it to show both sides. One behavior per test.
- Many inputs, one rule: `@pytest.mark.parametrize("value, expected", [...], ids=[...])` instead of a loop
  inside the test, so each case reports on its own.
- Assert the specific error: `with pytest.raises(ValueError, match="이메일")`, not a bare `pytest.raises(Exception)`.
- Fixtures provide setup; `yield` fixtures handle teardown. Keep their scope `function` unless setup is
  expensive and the state is truly read-only.
- Files and directories: `tmp_path`, never a fixed path. Environment variables and attributes: `monkeypatch`
  (`setenv`, `setattr`), which undoes itself after the test.
- Async: use the plugin the project already has (`@pytest.mark.asyncio` with `pytest-asyncio`, or
  `@pytest.mark.anyio`); check whether its mode is `auto` before adding markers. Don't `sleep` to wait —
  await the event.
- Fakes: replace the network, clock, filesystem and randomness at the boundary (inject the client, freeze
  the clock with what the project uses); keep your own logic real. Patch where a name is **looked up**
  (`mock.patch("app.users.service.send_email")`), not where it's defined.
- Property tests (`hypothesis`) fit parsers, round-trips and "never crashes for any input" — only if the
  project already uses it.
- Keep tests independent: no reliance on order, no shared mutable module state, no real network.

## Step 4 — Run It

Prefix with the project's runner (`uv run`, `poetry run`) or use the active virtualenv:

```bash
pytest                                  # everything
pytest tests/users/test_service.py::test_rejects_empty_email -x -vv   # one test, stop at first failure
pytest -k "email and not slow"          # by keyword
pytest --lf                             # rerun last failures
pytest --cov=app --cov-report=term-missing   # only if pytest-cov is already a dependency
```

A new test must be **red before green**: run it against the code without the change and watch it fail for
the right reason. A test that passes before the fix proves nothing.
