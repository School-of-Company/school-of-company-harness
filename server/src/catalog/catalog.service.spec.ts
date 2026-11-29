import { fileURLToPath } from 'node:url';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { CatalogService } from './catalog.service.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const config = { get: () => root } as unknown as ConfigService;

describe('CatalogService 규칙 항목', () => {
  const rules = new CatalogService(config)
    .listItems()
    .filter((item) => item.category === 'claude-rule');

  it('배포용 규칙은 .claude/rules/ 바로 아래에서 읽고 설명을 함께 싣는다', () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.path).toMatch(/^\.claude\/rules\/[^/]+\.md$/);
      expect(rule.description).toBeTruthy();
    }
  });

  it('description이 없는 이 레포 자신의 규칙은 카탈로그에 넣지 않는다', () => {
    expect(rules.map((rule) => rule.title)).not.toContain('catalog');
    expect(rules.map((rule) => rule.title)).not.toContain('server');
    expect(rules.map((rule) => rule.title)).not.toContain('commit-conventions');
  });
});
