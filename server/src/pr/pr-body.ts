import type { CatalogItem } from '../catalog/catalog.types.js';
import { DEFAULT_TITLE_STYLE, type TitleStyle } from './pr-title-style.js';

/** 카탈로그 원본 레포. 일괄 업데이트가 자기 자신에게 PR을 보내지 않도록 `update/`도 이 값을 쓴다. */
export const SOURCE_REPO = 'School-of-Company/school-of-company-harness';
const SOURCE_REPO_URL = `https://github.com/${SOURCE_REPO}`;

/**
 * 내부 카테고리(플랫폼별로 6종)를 사용자에게 보여줄 3개 그룹으로 접는다.
 * PR을 읽는 사람에겐 "이게 Claude용인지 Codex용인지"는 배지로 따로 표시하므로,
 * 그룹은 기능 종류(스킬/에이전트/훅/규칙)로만 나누는 게 읽기 쉽다.
 */
const GROUP_LABELS: Record<string, string> = {
  'claude-skill': '스킬',
  'codex-skill': '스킬',
  'claude-agent': '에이전트',
  'codex-agent': '에이전트',
  'claude-hook': '훅',
  'codex-hook': '훅',
  'claude-rule': '규칙',
};

/** 출력 순서를 고정해, 선택 순서와 무관하게 PR 형태가 항상 일정하도록 한다. */
const GROUP_ORDER = ['스킬', '에이전트', '훅', '규칙'];

function platformOf(item: CatalogItem): 'Claude' | 'Codex' {
  return item.category.startsWith('claude') ? 'Claude' : 'Codex';
}

/**
 * 같은 이름이 Claude·Codex 양쪽으로 들어오는 경우가 대부분이라, 이름 기준으로 묶는다.
 * 리뷰어가 궁금한 건 "무엇이 추가됐나"이고 플랫폼은 그 다음이다.
 */
interface GroupedItem {
  name: string;
  platforms: string[];
  hasHookDependency: boolean;
  hookWiringFile?: string;
  /** 이 항목이 참조해서 함께 실려가는 공용 문서의 파일명. */
  sharedDocs: string[];
}

/**
 * `sharedByItem`은 항목 id → 그 항목이 참조하는 공용 문서 경로. Claude와 Codex가 같은 문서의
 * 서로 다른 사본(`.claude/shared/`, `.agents/shared/`)을 가리키므로, 파일명만 남겨 한 줄로 합친다.
 */
function groupItems(
  items: CatalogItem[],
  sharedByItem: Map<string, string[]> = new Map(),
): Map<string, GroupedItem[]> {
  const byGroup = new Map<string, Map<string, GroupedItem>>();

  for (const item of items) {
    const group = GROUP_LABELS[item.category];
    if (!byGroup.has(group)) byGroup.set(group, new Map());
    const bucket = byGroup.get(group)!;

    const existing = bucket.get(item.title);
    const platform = platformOf(item);
    const isHook =
      item.category === 'claude-hook' || item.category === 'codex-hook';
    const docs = (sharedByItem.get(item.id) ?? []).map((path) =>
      path.split('/').pop()!,
    );

    if (existing) {
      existing.platforms.push(platform);
      if (isHook) existing.hasHookDependency = true;
      for (const doc of docs) {
        if (!existing.sharedDocs.includes(doc)) existing.sharedDocs.push(doc);
      }
    } else {
      bucket.set(item.title, {
        name: item.title,
        platforms: [platform],
        hasHookDependency: isHook,
        hookWiringFile: isHook
          ? item.category === 'claude-hook'
            ? 'settings.json'
            : 'hooks.json'
          : undefined,
        sharedDocs: [...new Set(docs)],
      });
    }
  }

  const result = new Map<string, GroupedItem[]>();
  for (const group of GROUP_ORDER) {
    const bucket = byGroup.get(group);
    if (bucket) result.set(group, [...bucket.values()]);
  }
  return result;
}

/**
 * 무엇이 들어왔는지를 한 줄로 요약한다 — PR 제목과 커밋 메시지가 같은 문구를 쓴다.
 *
 * 예전에는 `3개 항목`처럼 총개수만 적었는데, PR 목록에서 제목만 보고는 무엇이 들어왔는지 알 수
 * 없었다. 항목이 하나면 이름을 쓰고(`test 스킬`), 여러 개면 그룹별 개수로 줄인다
 * (`스킬 10 · 에이전트 4 · 훅 5`).
 */
function summarize(selectedItems: CatalogItem[]): string {
  const entries = [...groupItems(selectedItems).entries()];
  const totalNames = entries.reduce((sum, [, list]) => sum + list.length, 0);

  if (totalNames === 1) {
    const [group, list] = entries[0];
    return `${list[0].name} ${group}`;
  }

  return entries.map(([group, list]) => `${group} ${list.length}`).join(' · ');
}

/**
 * 대상 레포용 PR 제목 (`.claude/rules/catalog.md` 참고).
 *
 * `하네스 동기화`를 앞에 세우고 내용을 뒤에 붙인다. 이 PR을 받는 저장소에는 사람이 직접 만든
 * PR이 섞여 있으므로, 목록에서 "하네스가 보낸 것"이 한눈에 구분되는 편이 낫다. 대신 정보가
 * 없는 꼬리말("~ 추가")은 떼고, 무엇이 들어왔는지가 바로 오게 했다.
 *
 * 접두어는 대상 레포가 정한다(`pr-title-style.ts`). 레포마다 CI의 제목 검사가 달라서, 어떤 곳은
 * `[scope] 설명`을 필수로 걸고 어떤 곳은 접두어를 금지한다. `하네스 동기화 —` 부분은 어느 쪽이든 같다.
 */
export function buildPrTitle(
  selectedItems: CatalogItem[],
  style: TitleStyle = DEFAULT_TITLE_STYLE,
): string {
  const title = `하네스 동기화 — ${summarize(selectedItems)}`;
  return style === 'scoped' ? `[global] ${title}` : title;
}

/**
 * 커밋 메시지는 제목과 같은 요약을 쓰지만 `하네스 동기화` 접두어는 뺀다 — 커밋 컨벤션의
 * scope(`harness`)가 이미 같은 말을 하고 있어 두 번 적을 이유가 없다.
 */
export function buildCommitMessage(selectedItems: CatalogItem[]): string {
  return `chore(harness): ${summarize(selectedItems)} 동기화`;
}

/**
 * PR 본문을 만든다 (`.claude/rules/catalog.md` "PR Body Content").
 *
 * 이 PR을 받는 사람은 하네스를 모를 수 있으므로 출처와 성격을 먼저 밝히고, 그다음 무엇이
 * 들어왔는지 나열한다. 나열되는 건 **사용자가 실제로 체크한 항목만**이고, 훅 때문에 자동으로
 * 딸려간 dispatcher·설정 파일은 별도 항목이 아니라 해당 훅의 하위 설명으로 표시한다 —
 * "내가 고른 것"과 "시스템이 채운 것"이 구분돼야 리뷰가 쉽다.
 */
export function buildPrBody(
  selectedItems: CatalogItem[],
  upToDateItems: CatalogItem[] = [],
  sharedByItem: Map<string, string[]> = new Map(),
  options: { update?: boolean } = {},
): string {
  const grouped = groupItems(selectedItems, sharedByItem);
  const hasHook = [...grouped.values()]
    .flat()
    .some((item) => item.hasHookDependency);

  const sections = [...grouped.entries()].map(([group, list]) => {
    const lines = list.map((item) => {
      const platforms = item.platforms.map((p) => `\`${p}\``).join(', ');
      const notes: string[] = [];
      if (item.hasHookDependency) {
        notes.push(
          `훅은 단독으로 동작하지 않아 \`dispatcher\`와 \`${item.hookWiringFile}\`이 함께 포함됩니다`,
        );
      }
      if (item.sharedDocs.length > 0) {
        const docs = item.sharedDocs.map((doc) => `\`${doc}\``).join(', ');
        notes.push(`규칙이 적힌 공용 문서 ${docs}이(가) 함께 포함됩니다`);
      }
      return [
        `- **${item.name}** (${platforms})`,
        ...notes.map((n) => `  - ${n}`),
      ].join('\n');
    });
    return `### ${group}\n\n${lines.join('\n')}`;
  });

  const notes = [
    '- 위에 적힌 경로의 파일만 추가·갱신되며, 그 밖의 파일은 건드리지 않습니다.',
  ];
  if (upToDateItems.length > 0) {
    // 고른 항목 중 내용이 이미 같은 것은 커밋에서 빠진다. 그 사실을 적어 두지 않으면
    // "분명히 체크했는데 PR에 없다"로 읽히므로, 빠진 이유를 본문에서 밝힌다.
    const names = [...new Set(upToDateItems.map((item) => item.title))]
      .map((name) => `\`${name}\``)
      .join(', ');
    notes.push(
      `- ${names}은(는) 이미 같은 내용이어서 이번 커밋에서 제외했습니다.`,
    );
  }
  if (hasHook) {
    notes.push(
      '- `.claude/settings.json`은 덮어쓰지 않고 기존 내용에 훅 설정만 병합합니다.',
    );
  }
  if (options.update) {
    // 이 저장소가 이미 쓰고 있는 항목의 최신본이다. 사용자가 파일을 직접 고쳐 썼다면 그 내용이
    // 덮어써지는데, PR 리뷰가 그걸 막을 유일한 안전장치라 diff를 확인하라고 명시한다.
    notes.push(
      '- 이 저장소에 이미 있는 항목을 최신 내용으로 갱신하는 PR입니다. 해당 파일을 직접 수정했다면 그 내용이 덮어써지므로, 머지하기 전에 diff를 확인하세요.',
    );
  }
  notes.push('- 머지하면 다음 세션부터 적용됩니다.');

  return [
    `[school-of-company-harness](${SOURCE_REPO_URL})에서 이 저장소에 필요한 AI 도구 설정만 골라 보낸 PR입니다.`,
    '',
    '## 포함된 항목',
    '',
    sections.join('\n\n'),
    '',
    '## 참고',
    '',
    notes.join('\n'),
    '',
  ].join('\n');
}
