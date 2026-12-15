---
name: write-issue
description: Turn follow-up work, review findings, deferred scope, or a reported bug into a GitHub issue. Picks the kind (bug, task, decision), checks for duplicates, writes the title and body, and creates it after the user confirms.
allowed-tools: Bash(git *:*), Bash(gh issue *:*), Bash(gh label *:*), Bash(bash *create-issue.sh:*), Bash(cat *:*), Bash(ls *:*), Bash(rm ISSUE_BODY*.md:*), AskUserQuestion, Read, Write
---

## Step 1 — Gather Context

Read what the repo already has before writing anything:

```bash
gh issue list --state all --limit 100 --search "<keywords>"
gh label list --limit 100
```

- **Check the current code before writing.** Drop work that is already done; when only part of it remains,
  narrow the issue to that part. Verify every path, key, class, and endpoint you are going to mention.
- **Look for a duplicate.** When a matching issue exists, report it to the user instead of creating
  another one.
- An issue holds work to do. Leave out routine checks (re-running a deploy, eyeballing a dashboard)
  unless the user asks for them.

## Step 2 — Choose the Kind

The kind decides the body's shape (Step 4). Match it to the work, not to the repo's issue templates:

| The issue is… | Kind |
|---|---|
| An observed malfunction with a way to reproduce it | bug |
| Planned work, a follow-up, an improvement whose direction is settled | task |
| Work where the approach is still undecided | decision |

Pick **exactly one** label by meaning from the repo's own list. If nothing fits, attach none — a wrong
label is worse than no label. Never create a label, and never use ones that people assign by judgment
(`help wanted`, `good first issue`, `duplicate`, `wontfix`, `blocked`).

## Step 3 — Title

Read the repo's recent issue titles first and match their shape. When they follow no pattern, use
`[scope] description`, taking the scope from `.claude/shared/commit-conventions.md` — it holds the
commands for reading the repo's existing scope vocabulary and the fallback for deriving one. It ships with
this skill, so it is always present.

- One scope, never several joined together. When the work spans domains, use the repo's `global`-like
  scope.
- The description says what changes or what goes wrong, in plain words a reader understands without
  knowing the code. Use identifiers only when there is no plain word for them.
- Max 50 characters, no emojis.

## Step 4 — Body

A short decision record. One to three sentences or bullets per section; omit a section that has nothing
real to say — no "없음" placeholders.

**bug** — make it reproducible, nothing more:

```markdown
## 문제
<when I do X, I expect Y, but Z happens>

## 재현 방법
1. …

## 로그·응답
<the real error, request and response — real payloads over descriptions>
```

Do not write the root cause, even when you know it. The issue tracks the problem; the analysis goes in
the PR that fixes it.

**task** — three sections:

```markdown
## 문제와 이유
<what is wrong now, and what happens if it is left alone>

## 목표와 범위
- 하는 것: …
- 하지 않는 것: …

## 완료 조건
- <a state someone can check: "`GET /catalog` responds within 200ms", not "improve performance">
```

**decision** — the task sections, plus:

```markdown
## 제약과 전제
<technical limits, policy, deadline, earlier decisions this must respect>

## 검토 중인 대안
| 대안 | 장점 | 단점 |
|---|---|---|

## 열린 질문
- <what is still undecided, and who decides it>
```

- No checkboxes: the issue closes when the PR that `Closes` it merges, and nobody ticks the boxes. The
  only exception is delivery split across several PRs — one `- [ ]` per PR, written as an outcome
- **검토 중인 대안**: only alternatives that actually came up (conversation, review, code). Never invent one
- Put the source (the PR, the review comment) and related issues as a last line, e.g. `출처: #123`
- Backtick paths, config keys, endpoints, commands, and identifiers.
- Assert only what you verified. Mark the rest "not verified yet" in the body.
- Leave out secrets and personal data — an issue is visible to everyone who can see the repo.
- Write in the language the repo's existing issues use; Korean when there are none.

## Step 5 — Preview and Confirm

Write each body to `ISSUE_BODY.md` (numbered when there are several), then show:

```
## 이슈 미리보기
- 종류: <bug | task | decision>
- 제목: [scope] description
- 라벨: <label or none>

[body]
```

With several issues, show a table of titles first, then each body. Use AskUserQuestion to confirm before
creating — creating an issue publishes it, and it may be cached or indexed even if deleted later.

## Step 6 — Create

```bash
bash "${CLAUDE_SKILL_DIR}/scripts/create-issue.sh" "<confirmed-title>" "ISSUE_BODY.md" "<label>"
```

The script drops the label and creates the issue unlabeled when the repo does not define it. Never create
the missing label or swap in a different one.

Show each issue URL, and say in one line if a label was dropped. Then remove the `ISSUE_BODY*.md` files.
