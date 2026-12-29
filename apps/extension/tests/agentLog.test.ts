import { describe, expect, it } from 'vitest';
import { agentMessage, progressLines } from '../lib/types';

const line = (event: unknown) => JSON.stringify(event);

describe('에이전트 진행 로그', () => {
  const log = [
    line({
      type: 'system',
      subtype: 'init',
      model: 'claude-x',
      session_id: 's',
    }),
    line({
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: '항목을\n읽겠습니다.' },
          { type: 'tool_use', name: 'Read', input: { file_path: 'a.tsx' } },
        ],
      },
    }),
    line({
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', content: '파일 내용', is_error: false },
        ],
      },
    }),
    line({
      type: 'assistant',
      message: {
        content: [
          {
            type: 'tool_use',
            name: 'Bash',
            input: { command: 'git fetch origin main', description: '받기' },
          },
        ],
      },
    }),
    line({
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            content: [{ type: 'text', text: 'permission denied' }],
            is_error: true,
          },
        ],
      },
    }),
    line({
      type: 'result',
      subtype: 'success',
      is_error: false,
      result: '명령을 허용해 주세요.',
      permission_denials: [
        { tool_name: 'Bash', tool_input: { command: 'git fetch origin main' } },
      ],
    }),
  ].join('\n');

  it('stream-json 이벤트를 진행 줄로 바꾼다(성공한 도구 결과는 줄이지 않는다)', () => {
    expect(progressLines(log)).toEqual([
      { kind: 'start', text: '시작 · claude-x' },
      { kind: 'say', text: '항목을 읽겠습니다.' },
      { kind: 'tool', tool: 'Read', text: 'a.tsx' },
      { kind: 'tool', tool: 'Bash', text: 'git fetch origin main' },
      { kind: 'error', text: 'permission denied' },
      { kind: 'end', text: '끝남 · 거부된 도구 1번' },
    ]);
  });

  it('쓰는 중인 마지막 줄은 건너뛰고, JSON 이 아닌 출력은 그대로 보인다', () => {
    expect(
      progressLines(
        `${line({ type: 'system', subtype: 'init' })}\n{"type":"assi`,
      ),
    ).toEqual([{ kind: 'start', text: '시작' }]);
    expect(progressLines('plain output\n')).toEqual([
      { kind: 'raw', text: 'plain output' },
    ]);
  });

  it('마지막 말은 result 의 글과 거부된 도구, 아니면 출력 끝부분', () => {
    expect(agentMessage(log)).toBe(
      '명령을 허용해 주세요.\n\n거부된 도구:\n- Bash: git fetch origin main',
    );
    expect(agentMessage('작업했습니다.\n끝.')).toBe('작업했습니다.\n끝.');
    expect(agentMessage('x'.repeat(50), 10)).toBe(`…${'x'.repeat(10)}`);
  });
});
