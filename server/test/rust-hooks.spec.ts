import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * rustfmt·clippy 훅 모듈이 Cargo 프로젝트의 .rs 파일에서만 도는지 확인한다.
 * 실제 도구 대신, 받은 인자와 실행 위치를 기록하는 가짜 rustfmt·cargo를 PATH 앞에 둔다.
 */
const hasJq = spawnSync('jq', ['--version']).status === 0;
const root = fileURLToPath(new URL('../../', import.meta.url));
const modules = {
  claude: (name: string) => `.claude/hooks/modules/${name}/postToolUse.sh`,
  codex: (name: string) => `.codex/hooks/modules/${name}/post-tool-use.sh`,
};

function setup(cargoToml?: string) {
  const repo = mkdtempSync(join(tmpdir(), 'crate-'));
  const bin = mkdtempSync(join(tmpdir(), 'bin-'));
  const log = join(bin, 'calls.log');
  for (const tool of ['rustfmt', 'cargo']) {
    writeFileSync(
      join(bin, tool),
      `#!/usr/bin/env bash\necho "${tool} $* @ $(pwd)" >> "${log}"\n`,
    );
    chmodSync(join(bin, tool), 0o755);
  }
  mkdirSync(join(repo, 'src'));
  if (cargoToml) writeFileSync(join(repo, 'Cargo.toml'), cargoToml);
  writeFileSync(join(repo, 'src/main.rs'), 'fn main() {}\n');
  writeFileSync(join(repo, 'README.md'), '');

  const run = (script: string, file: string) => {
    spawnSync('bash', [root + script], {
      input: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: join(repo, file) },
        cwd: repo,
      }),
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    try {
      return readFileSync(log, 'utf8').trim().split('\n');
    } catch {
      return [];
    }
  };
  return { repo, run };
}

describe.skipIf(!hasJq).each(Object.entries(modules))('%s', (_, path) => {
  it('rustfmt는 크레이트의 edition으로 편집한 파일만 포맷한다', () => {
    const { repo, run } = setup('[package]\nname = "a"\nedition = "2024"\n');

    expect(run(path('rustfmt'), 'src/main.rs')).toEqual([
      `rustfmt --edition 2024 ${join(repo, 'src/main.rs')} @ ${process.cwd()}`,
    ]);
  });

  it('clippy는 그 파일이 속한 크레이트 디렉터리에서 돈다', () => {
    const { repo, run } = setup('[package]\nname = "a"\n');

    const calls = run(path('clippy'), 'src/main.rs');

    expect(calls.at(-1)).toMatch(
      new RegExp(
        `^cargo clippy -q --message-format short @ .*${repo.split('/').pop()}$`,
      ),
    );
  });

  it('.rs가 아니거나 Cargo.toml이 없으면 아무 도구도 부르지 않는다', () => {
    const noCargo = setup();
    expect(noCargo.run(path('rustfmt'), 'src/main.rs')).toEqual([]);
    expect(noCargo.run(path('clippy'), 'src/main.rs')).toEqual([]);

    const notRust = setup('[package]\nname = "a"\n');
    expect(notRust.run(path('rustfmt'), 'README.md')).toEqual([]);
    expect(notRust.run(path('clippy'), 'README.md')).toEqual([]);
  });
});
