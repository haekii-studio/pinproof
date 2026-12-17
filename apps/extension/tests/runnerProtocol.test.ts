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
    expect(shared.RUNNER_STALE_MS).toBeGreaterThan(runnerProtocol.HEARTBEAT_MS * 2);
  });

  it('러너가 만드는 프롬프트는 [프롬프트 복사] 와 같다', () => {
    expect(promptFor(['013.md', '014.md'], 'UI·UX 개선')).toBe(itemsPrompt(['013.md', '014.md'], 'UI·UX 개선'));
    expect(promptFor(['013.md'])).toBe(itemsPrompt(['013.md']));
  });

  it('요청 id 는 만든 순서대로 정렬된다', () => {
    const a = shared.newRunnerRequest(['013.md'], '버그', new Date('2026-12-17T01:02:03.000Z'));
    const b = shared.newRunnerRequest(['014.md'], '버그', new Date('2026-12-17T01:02:04.000Z'));
    expect(a).toMatchObject({ protocol: 1, state: 'queued', items: ['013.md'], category: '버그' });
    expect([b.id, a.id].sort()).toEqual([a.id, b.id]);
  });

  it('러너 연결은 버전이 같고 상태가 최근일 때만 본다', () => {
    const now = Date.parse('2026-12-17T01:00:30.000Z');
    const status = { protocol: 1, version: '0.1.0', agent: 'claude', pid: 1, updatedAt: '2026-12-17T01:00:20.000Z', busy: null };
    expect(shared.isRunnerReady(status, now)).toBe(true);
    expect(shared.isRunnerReady({ ...status, updatedAt: '2026-12-17T00:59:00.000Z' }, now)).toBe(false);
    expect(shared.isRunnerReady({ ...status, protocol: 2 }, now)).toBe(false);
    expect(shared.isRunnerReady(null, now)).toBe(false);
  });
});
