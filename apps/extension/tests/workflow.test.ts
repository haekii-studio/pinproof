import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isShippedWorkflow, WORKFLOW_MD, workflowHash } from '../lib/templates';

const v5 = fs.readFileSync(
  new URL('./fixtures/workflow-v5.md', import.meta.url),
  'utf8',
);

describe('isShippedWorkflow', () => {
  it('지금 처리 절차의 해시가 SHIPPED_HASHES 에 있다', async () => {
    expect(
      await isShippedWorkflow(WORKFLOW_MD),
      `lib/templates.ts 의 SHIPPED_HASHES 에 '${await workflowHash(WORKFLOW_MD)}' 를 더하세요`,
    ).toBe(true);
  });

  it('지난 버전도 써 준 그대로면 알아본다. 줄바꿈만 다른 것은 고친 것이 아니다', async () => {
    expect(await isShippedWorkflow(v5)).toBe(true);
    expect(await isShippedWorkflow(v5.replace(/\n/g, '\r\n'))).toBe(true);
  });

  it('한 줄이라도 고쳤으면 고친 파일이다', async () => {
    expect(await isShippedWorkflow(`${v5}\n- 우리 팀 규칙\n`)).toBe(false);
  });
});
