---
paths:
  - ".claude/**"
  - ".agents/**"
  - ".codex/**"
---

# Catalog Conventions

No manifest registration is needed. The path convention under `.claude/` and `.agents/`/`.codex/` itself
is the catalog metadata — commit a file to the right location and the web app picks it up on its next read.

## Adding a New Item

- **Claude skill**: `.claude/skills/<name>/SKILL.md`
- **Claude agent**: `.claude/agents/<name>.md`
- **Claude hook module**: `.claude/hooks/modules/<name>/preToolUse.sh` or `postToolUse.sh`
  - `exit 2` = block the tool call, `exit 0` = pass through
  - Hooks never work standalone — see "Catalog Item Dependency Rule" below
  - **Guard modules block by reversibility, not by how alarming a command looks.** `rm -rf dist` is a
    rebuild away; `rm -rf .` is not. `git push --force-with-lease` cannot overwrite someone else's
    commit; bare `--force` can. A guard that blocks the safe cases gets switched off, and then the
    dangerous ones are open too — so match on the path and the flag, not on the command name.
  - **Secrets leak in both directions.** `secret-guard` checks content on the way into a file *and*
    blocks reading `.env`/key files through Bash — one `cat .env` puts the values in the transcript and
    the logs, which is the more common leak of the two.
  - **One module per tool, and it must detect its own tool before acting.** A linter module checks for
    that linter's config/declaration and exits 0 when absent, so installing it into a project that uses
    a different tool is harmless. What that safety hides is the reverse case: a project using `oxlint`
    with only the `eslint` module installed gets silence that looks like a passing lint. So when the team
    adopts a tool we don't have a module for, add the module rather than widening an existing one —
    `eslint` and `oxlint` are separate items for this reason.

- **Claude rule**: `.claude/rules/<name>.md` with a `description` in the frontmatter (and `paths:` if it
  applies only to some files). It ships to the same path in the target repo — no subdirectory. The
  `description` is what makes it a catalog item: this repo's own conventions live in the same folder
  without one (`catalog.md`, `server.md`, `commit-conventions.md`) and must never reach a target repo, so
  never add a `description` to them. A stack-specific rule carries the stack in its name
  (`kotlin-spring-conventions`), like skills. Rules are Claude-only: Codex has no rules directory, so
  there is no mirror

Every item is mirrored for Codex unless it's genuinely Claude-only:

- **Codex skill**: `.agents/skills/<name>/SKILL.md` — mirror of the Claude skill, adapted per the rules below
- **Codex agent**: `.codex/agents/<name>.toml` — see "Claude → Codex Agent Conversion" below
- **Codex hook module**: `.codex/hooks/modules/<name>/pre-tool-use.sh` or `post-tool-use.sh` (kebab-case
  filenames, unlike Claude's camelCase)

## Claude → Codex Skill Adaptation

Codex skills are not a byte-for-byte copy — apply these mechanical changes when mirroring:

- Codex has no subagents. A Claude skill that fans work out with the `Agent` tool becomes sequential
  passes in the mirror — keep the *structure* (same lenses, same verification), drop the parallelism,
  and say in the mirror that the Claude version fans out. Don't leave `Agent` in `allowed-tools`

- Replace `${CLAUDE_SKILL_DIR}` with the literal path (`.agents/skills/<name>/...`) — Codex doesn't expand
  that variable
- Drop frontmatter fields Codex doesn't support: `disable-model-invocation`
- Codex has no `AskUserQuestion` tool — replace "Use AskUserQuestion to ask..." with a plain "Ask the
  user..." instruction, and drop it from `allowed-tools`
- Keep our own conventions (commit/PR format, label count, etc.) identical between Claude and Codex
  versions — only adapt genuine platform incompatibilities, don't inherit unrelated wording drift from
  upstream sources

## Claude → Codex Agent Conversion

Claude and Codex use different agent formats — same intent, different header:

- Claude: `.claude/agents/<name>.md` — YAML frontmatter (`name`, `description` required; `tools`, `model`,
  `color` optional) + prompt body
- Codex: `.codex/agents/<name>.toml` — `name`, `description`, `developer_instructions` required
  - `developer_instructions` must be a TOML **literal string** (`'''…'''`) — backslashes in prompt text
    (e.g. grep patterns) collide with basic-string escaping
  - Claude's `tools:` allowlist has no 1:1 Codex equivalent → map read-only agents to
    `sandbox_mode = "read-only"`, editing agents to `"workspace-write"`
  - Omit Codex's `model` field (avoid invalid IDs) and use `model_reasoning_effort`
    (`low`/`medium`/`high`) to size the task instead

## Catalog Item Dependency Rule

Most checkboxes are independent, but **hook-related items are an exception**. Claude and Codex hooks are
fully independent systems — enabling one does not enable the other.

- Selecting any Claude hook module (`secret-guard`, `eslint`, `ktlint`, etc.) automatically pulls in
  `dispatcher` (`preToolUse.sh`/`postToolUse.sh`) and `settings.json`.
- Selecting any Codex hook module automatically pulls in `.codex/hooks/dispatcher/` and `.codex/hooks.json`.
- The web UI never shows `dispatcher`/`settings.json`/`hooks.json` as their own checkboxes — they're derived
  automatically from whichever hook modules are checked.
- `settings.json` (Claude) is never a plain file copy — it's **merged at PR-generation time**:
  1. If zero Claude hook modules are selected, no `settings.json`-related file is included in the PR.
  2. If one or more are selected:
     - Fetch the target repo's existing `.claude/settings.json` first (fall back to
       `.claude/templates/settings-base.json` if it doesn't have one)
     - Merge in the entries from `.claude/templates/settings-hooks.json` **per hook entry**, not by
       replacing the `hooks` key — append what's missing, skip what's already wired (matched on the
       script path with quotes and `$CLAUDE_PROJECT_DIR/` stripped, so a differently written `matcher` or
       path doesn't wire the dispatcher twice)
     - **Our own older wiring is upgraded in place**, not duplicated: a dispatcher entry written with a
       relative path gets the `"$CLAUDE_PROJECT_DIR"/…` path, and a `matcher` that is still exactly the old
       `Bash` becomes `Bash|Write|Edit`. A matcher a person narrowed on purpose is left alone
     - `PostToolUse` is only wired when a selected hook has a `postToolUse.sh` — `secret-guard` and
       `command-guard` are PreToolUse-only, and wiring a dispatcher with nothing to run is a process spawn
       on every edit for no effect
     - Add the resulting `settings.json` plus the dispatcher scripts to the file list automatically
  - Always start from the target repo's existing file so we never clobber its custom settings. Top-level
    keys (`permissions`, `language`, …) are not the only thing at risk: replacing the `hooks` key wholesale
    silently drops hook entries the target repo added itself, which is a bug we shipped once — a repo's own
    `Bash(git commit*)` → `preCommit.sh` entry disappeared while the script file stayed, so the hook died
    without a trace. Entry-level merge (`server/src/pr/settings-merge.ts`) is what keeps that from
    recurring; it's also idempotent, so a repo that already has our wiring sees no diff at all.
  - `.codex/hooks.json` is a fixed dispatcher-wiring file (no per-project custom keys observed so far) — copy
    it as-is alongside `.codex/hooks/dispatcher/` when any Codex hook module is selected.

### Shared Reference Documents

Hooks aren't the only dependency. An item may reference a document under `.claude/shared/`
(`.agents/shared/` for the Codex copy), and when it does the server ships that document alongside it
(`server/src/pr/shared-references.ts`).

- **The reference is the declaration.** A path written inside the item's own files is what pulls the
  document in — no manifest to register, same as the rest of the catalog.
- `shared/` isn't scanned by `CatalogService`, so these documents never show up as their own checkbox.
- A referenced path that doesn't exist in the catalog throws, naming the file that referenced it.
  Skipping it silently would install a skill that tells its reader to open a file that isn't there.
- Nested references (a shared document referencing another) are not followed — keep them one level deep.

`.claude/shared/commit-conventions.md` is why this exists. `git-commit` and `write-pr` have to agree on
the commit and PR format, but they're separate checkboxes, so each carried its own copy of the rules —
and they drifted. `write-pr` was fixed to read the scope vocabulary off the target repo while
`git-commit` kept a hardcoded list still containing a scope this repo had retired, so a repo that
installed both got commits and PRs with different vocabularies. One copy, pulled in by whoever
references it, is what keeps that from recurring.

## Subagents in Skills

A skill may fan work out to subagents (`Agent` tool, `subagent_type: "general-purpose"` — a target repo
has no custom agent types defined). Three conditions before reaching for it:

- **There must be separate lenses, not just volume.** The gain is that one context holds one question;
  four concerns in one pass get reviewed shallowly. Splitting the same question across agents only
  multiplies cost.
- **The skill must still work without them.** Some setups have no `general-purpose` type, and `Agent`
  can be absent from the tool set — so every such skill states a single-context fallback.
- **The input cost is multiplied by the agent count, so cap it.** Every subagent re-reads the same
  material in its own context. A skill that fans out states a size threshold below which it works
  directly, spawns only the lenses that apply, passes pointers (a diff range, file paths) instead of
  pasted content, names `model: "sonnet"` for focused reads, and caps each reply's length — the tokens
  spent on a subagent's answer come back into the main context too.

Treat what comes back as **claims to verify, not results**: confirm each finding against the cited
`file:line`, confirm it's inside the diff under review, and merge duplicates. Claude Code scans subagent
output for instruction-shaped text before you see it, but that doesn't make the content correct.

## PR Diff Scope

The PR's file changes must be **strictly limited to the selected items plus their auto-included
dependencies** (see "Catalog Item Dependency Rule") — nothing else in the target repo may be touched.

- Build the commit tree from the target repo's current base tree, adding/replacing only the blobs for
  selected paths. Never clone-and-overwrite the whole repo, and never delete or modify a file that wasn't
  explicitly selected (or a resolved dependency of one).
- **Only send what actually differs.** Compare each file against the target's current tree (blob SHA, plus
  file mode) and drop the ones already identical — `server/src/pr/tree-diff.ts`. The harness fires at the
  same repo repeatedly, so a second run must produce a diff of the real changes, not a re-commit of
  everything the user checked. Consequences worth keeping: an item whose files are all unchanged is
  excluded from the PR title and listed under 참고 in the body (otherwise it reads as "I checked it but
  it's missing"), and a selection where nothing differs throws instead of opening an empty PR.
- Hook scripts go up as mode `100755`. `settings.json` runs `.claude/hooks/preToolUse.sh` as a command,
  so a `100644` script fails with "Permission denied" in the target repo.
- `settings.json` is the one exception with special handling (merge, not replace) — see the dependency rule
  above. Every other selected item is a straight file/directory copy at its catalog path.
- If the target repo already has a file at that path with different content, it is fine to overwrite it —
  that's the update the user asked for. What's not fine is touching a path the user never selected.

## PR Title & Base Branch

- Title is a fixed `하네스 동기화 —` prefix, then what was included, and **whether it gets a `[global]`
  scope in front is decided per target repo** (`server/src/pr/pr-title-style.ts`):

  ```
  [global] 하네스 동기화 — 스킬 10 · 에이전트 4 · 훅 5     (scoped)
  하네스 동기화 — test 스킬                              (plain)
  ```

  There is no format that passes everywhere — target repos run CI title checks that contradict each other:
  some require `[form|survey|json|global|ci/cd] 설명` as a required check, another forbids any scope prefix
  ("no scope prefix, no emoji, at most 50 characters"). A fixed title opens a red PR in whichever repos it
  disagrees with, every time the harness runs. The first fixed choice (`[global]` everywhere) broke the
  second kind; the second (no prefix everywhere) broke the first, on the very next run.

  The style is read from the repo, in this order: (1) its workflows' title check, but only the two shapes
  we can read reliably — a scope list that includes `global`, or wording that forbids a scope prefix; a
  check we can't read is "unknown", not a guess; (2) the convention in its last 30 PR titles, ignoring the
  harness's own and needing at least 5 others; (3) `scoped`. A failure while reading never blocks the PR —
  it falls back to the default and the repo's own CI says if that was wrong.

  One item is named outright; several collapse to per-group counts joined with ` · `. The prefix is there
  because these PRs land in a list next to human-authored ones — the reader should be able to tell at a
  glance which ones the harness sent. Don't append a verb ("~ 추가"): it carries no information the rest
  of the title doesn't already give.
- The commit message uses the same summary without the prefix — the commit convention's `harness` scope
  already says it: `chore(harness): 스킬 10 · 에이전트 4 · 훅 5 동기화`.
- No labels are attached to these PRs.
- The base branch is **not** auto-detected — `POST /pr` takes it as an explicit `baseBranch` field, set from
  the web UI (pre-fill it with the target repo's default branch as a convenience, but let the caller override
  it). There's no per-repo config file to read an override from anymore.
- Handling a second "Create PR" run against the same repo/selection (new branch vs. reusing an open PR) is
  left to the server implementation — not a fixed policy here.

## Error Handling

Two layers, deliberately different:

- **Request shape** (missing field, wrong type) — handled by `ValidationPipe` + `class-validator` on the DTO,
  per the `nestjs-arch` skill.
- **Business rules** (uninstalled repo, unknown `itemId`, missing base branch) — just throw. No fallback, no
  partial success, no silent skip; the caller is our own dashboard, not the public.
- **Someone else's fault, but fixable by the user** — throw a Nest exception whose message says what to do.
  A raw Octokit error surfaces in the web UI as `{"statusCode":500,"message":"Internal server error"}`,
  which sends the user to the server logs to learn something the API already knew. The two seen so far:
  a repo with no commits at all (GitHub answers `409 Git Repository is empty.`) and a base branch that
  doesn't exist (`404`) — both are now `ConflictException` / `NotFoundException` with a Korean message
  naming the repo and the fix. Add to that list rather than widening a catch-all.

## PR Body Content

`POST /pr` must never open a PR with a generic "files synced" message. The reader may not know what the
harness is, so the body states where it came from, then lists exactly what was included:

```markdown
[school-of-company-harness](...)에서 이 저장소에 필요한 AI 도구 설정만 골라 보낸 PR입니다.

## 포함된 항목

### 스킬

- **api-design** (`Claude`, `Codex`)

### 훅

- **secret-guard** (`Claude`)
  - 훅은 단독으로 동작하지 않아 `dispatcher`와 `settings.json`이 함께 포함됩니다

## 참고

- 위에 적힌 경로의 파일만 추가·갱신되며, 그 밖의 파일은 건드리지 않습니다.
- `.claude/settings.json`은 덮어쓰지 않고 기존 내용에 훅 설정만 병합합니다.
- 머지하면 다음 세션부터 적용됩니다.
```

- Group by kind (스킬/에이전트/훅) and **merge the same name across platforms** into one bullet with a
  platform tag — the same item usually arrives as both a Claude and a Codex entry, and listing it twice
  makes the PR look bigger than it is.
- List only what the user actually checked. Dependency-pulled files (`dispatcher`,
  `settings.json`/`hooks.json`, and any `shared/` document) appear as a sub-bullet under the item that
  pulled them in, never as their own item — "what I picked" and "what the system added" have to stay
  distinguishable.
- Group headers are only the kinds actually present (omit an empty "에이전트" section).
- The `settings.json` merge note only appears when a hook was selected.
