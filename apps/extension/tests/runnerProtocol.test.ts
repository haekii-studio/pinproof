import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as shared from '../lib/types';
import { itemsPrompt } from '../lib/markdown';
// 러너는 의존성 없는 Node 스크립트라 공용 패키지를 쓰지 않는다. 같은 약속을 쓰는지 여기서 맞춰 본다
import * as runnerProtocol from '../../runner/src/protocol.mjs';
import { promptFor } from '../../runner/src/runner.mjs';

describe('러너와의 약속', () => {
  it('형식 버전과 경로가 러너와 같다', () => {
    expect(shared.RUNNER_PROTOCOL).toBe(runnerProtocol.RUNNER_PROTOCOL);
    expect(shared.REQUESTS_DIR).toBe(runnerProtocol.REQUESTS_DIR);
    expect(shared.RUNNER_DIR).toBe(runnerProtocol.RUNNER_DIR);
    expect(shared.STATUS_FILE).toBe(runnerProtocol.STATUS_FILE);
    expect(shared.RUNNER_STALE_MS).toBe(runnerProtocol.RUNNER_STALE_MS);
    expect(shared.RUNNER_STALE_MS).toBeGreaterThan(
      runnerProtocol.HEARTBEAT_MS * 2,
    );
    expect(shared.PROJECT_ID_FILE).toBe(runnerProtocol.PROJECT_ID_FILE);
    expect(shared.NATIVE_HOST).toBe(runnerProtocol.NATIVE_HOST);
  });

  it('러너가 Chrome 에 등록하는 확장 ID 는 manifest 의 key 로 정해지는 ID 와 같다', () => {
    const config = readFileSync(
      new URL('../wxt.config.ts', import.meta.url),
      'utf8',
    );
    const key = config.match(/key: '([A-Za-z0-9+/=]+)'/)?.[1];
    expect(key).toBeTruthy();
    // Chrome: 공개키(DER)의 SHA-256 앞 16바이트를 16진수로 쓰고 0-f 를 a-p 로 바꾼다
    const hex = createHash('sha256')
      .update(Buffer.from(key!, 'base64'))
      .digest('hex')
      .slice(0, 32);
    const id = [...hex]
      .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
      .join('');
    expect(runnerProtocol.EXTENSION_ID).toBe(id);
  });

  it('러너가 만드는 프롬프트는 [프롬프트 복사] 와 같다', () => {
    expect(promptFor(['013.md', '014.md'], 'UI·UX 개선')).toBe(
      itemsPrompt(['013.md', '014.md'], 'UI·UX 개선'),
    );
    expect(promptFor(['013.md'])).toBe(itemsPrompt(['013.md']));
  });

  it('요청 id 는 만든 순서대로 정렬된다', () => {
    const a = shared.newRunnerRequest(
      ['013.md'],
      '버그',
      new Date('2026-12-17T01:02:03.000Z'),
    );
    const b = shared.newRunnerRequest(
      ['014.md'],
      '버그',
      new Date('2026-12-17T01:02:04.000Z'),
    );
    expect(a).toMatchObject({
      protocol: 2,
      state: 'queued',
      items: ['013.md'],
      category: '버그',
    });
    expect([b.id, a.id].sort()).toEqual([a.id, b.id]);
  });

  it('러너 연결은 버전이 같고 상태가 최근일 때만 본다', () => {
    const now = Date.parse('2026-12-17T01:00:30.000Z');
    const status = {
      protocol: 2,
      version: '0.1.0',
      agent: 'claude',
      pid: 1,
      updatedAt: '2026-12-17T01:00:20.000Z',
      busy: null,
    };
    expect(shared.isRunnerReady(status, now)).toBe(true);
    expect(
      shared.isRunnerReady(
        { ...status, updatedAt: '2026-12-17T00:59:00.000Z' },
        now,
      ),
    ).toBe(false);
    expect(shared.isRunnerReady({ ...status, protocol: 1 }, now)).toBe(false);
    expect(shared.isRunnerReady(null, now)).toBe(false);
  });

  it('가장 최근 요청이 미완료 · 실패로 끝났고 항목이 완료되지 않았을 때만 멈춘 요청으로 본다', () => {
    const base = { protocol: 2, createdAt: '', items: ['013.md', '014.md'] };
    const incomplete = {
      ...base,
      id: 'r1',
      state: 'incomplete' as const,
      completed: ['013.md'],
      incomplete: ['014.md'],
    };
    expect(shared.stoppedRequestFor([incomplete], '014.md')).toBe(incomplete);
    expect(shared.stoppedRequestFor([incomplete], '013.md')).toBeUndefined();
    expect(shared.stoppedRequestFor([incomplete], '015.md')).toBeUndefined();
    expect(
      shared.stoppedRequestFor(
        [{ ...base, id: 'r0', state: 'done' }],
        '014.md',
      ),
    ).toBeUndefined();
    // 다시 보내 처리 중이면 앞 요청의 미완료는 보이지 않는다
    const again = {
      ...base,
      id: 'r2',
      items: ['014.md'],
      state: 'running' as const,
    };
    expect(
      shared.stoppedRequestFor([again, incomplete], '014.md'),
    ).toBeUndefined();
    const failed = {
      ...again,
      state: 'failed' as const,
      error: '에이전트가 코드 1 로 끝났습니다.',
    };
    expect(shared.stoppedRequestFor([failed, incomplete], '014.md')).toBe(
      failed,
    );
    // 터미널 · Claude 앱으로 다시 보낸 기록이 더 최근이면 앞의 실패 표시는 보이지 않는다
    const launched = {
      ...again,
      id: 'r3',
      state: 'launched' as const,
      target: 'desktop' as const,
    };
    expect(
      shared.stoppedRequestFor([launched, failed], '014.md'),
    ).toBeUndefined();
  });
});
