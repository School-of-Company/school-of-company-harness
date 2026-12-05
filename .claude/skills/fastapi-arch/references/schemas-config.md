# Schemas and Settings

Check the Pydantic major version first (`grep -i pydantic pyproject.toml requirements*.txt`). The examples
are Pydantic v2; on v1, `model_config` is `class Config`, `model_validate` is `from_orm`, and
`field_validator` is `validator`.

## One Model per Direction

```python
class UserBase(BaseModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=50)

class UserCreate(UserBase):
    password: str = Field(min_length=8)

class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=50)

class UserResponse(UserBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
```

- `Create` carries what the client may set; `Update` makes fields optional and is applied with
  `body.model_dump(exclude_unset=True)` so an omitted field is not overwritten with `None`.
- `Response` never includes secrets (password hash, tokens, internal flags). `from_attributes=True` lets it be
  built from an ORM object.
- Never use the ORM model as a request body or `response_model` — it couples the API to the table and leaks
  every column.

## Response Filtering

The declared response type filters the output. Prefer the return annotation; use `response_model=` when
the function returns something else (an ORM object, a dict) that should be converted:

```python
@router.get("/{user_id}", response_model=UserResponse)
def get_user(user: Annotated[User, Depends(valid_user_id)]):
    return user          # ORM object → filtered through UserResponse
```

Return the model directly. No `{"success": true, "data": ...}` envelope — status codes carry success and
failure (see `api-design`).

## Validation

- Field constraints (`Field(gt=0)`, `min_length`, `pattern`) and types do the shape checks; FastAPI turns a
  failure into a 422 on its own.
- `@field_validator` / `@model_validator` for rules about the value itself (two fields that must agree).
- Rules that need the database (unique email, existing reference) belong in the service, not a validator.

## Settings

```python
# config.py
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    jwt_secret: SecretStr
    cors_origins: list[str] = []

@lru_cache
def get_settings() -> Settings:
    return Settings()

SettingsDep = Annotated[Settings, Depends(get_settings)]
```

- A required field without a default makes the app fail at startup when the value is missing — better
  than failing on the first request that needs it.
- Secrets are `SecretStr` so they don't print in logs or reprs.
- Services get settings injected; nothing outside `config.py` reads `os.environ`. Tests override
  `get_settings` instead of setting environment variables.
- `pydantic-settings` is a separate package from Pydantic v2 — check it's a dependency before using it.
