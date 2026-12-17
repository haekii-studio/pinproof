// 에이전트 실행 로그(.pinproof/runner/logs/<id>.log)를 사람이 읽는 진행 줄로 바꾼다.
// 러너(apps/runner, 빌드 없는 Node)와 패널이 함께 쓰므로 의존성 없는 JS 로 둔다. 타입은 agentLog.d.mts.
// Claude Code 는 --output-format stream-json --verbose 로 실행하면 한 줄에 이벤트 하나(JSON)를 낸다.
// JSON 이 아닌 줄(다른 에이전트, 예전 text 출력)은 그대로 보여 준다.

const clip = (text, max) => {
  const one = String(text ?? '').replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** 도구 입력에서 한 줄로 보여 줄 값 */
function toolTarget(input) {
  if (!input || typeof input !== 'object') return '';
  for (const key of ['command', 'file_path', 'path', 'notebook_path', 'pattern', 'url', 'query', 'description', 'prompt']) {
    if (typeof input[key] === 'string' && input[key]) return input[key];
  }
  if (Array.isArray(input.todos)) return `할 일 ${input.todos.length}개`;
  return '';
}

function resultText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : (c?.text ?? ''))).join(' ');
  return '';
}

/**
 * 로그 한 줄을 진행 줄로. 보여 줄 것이 없으면 null.
 * @param {string} raw
 * @param {number} [max] 한 줄 최대 글자
 */
export function progressLine(raw, max = 200) {
  const line = raw.trim();
  if (!line) return null;
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return [{ kind: 'raw', text: clip(line, max) }];
  }
  if (!event || typeof event !== 'object') return [{ kind: 'raw', text: clip(line, max) }];
  switch (event.type) {
    case 'system':
      return event.subtype === 'init' ? [{ kind: 'start', text: `시작${event.model ? ` · ${event.model}` : ''}` }] : null;
    case 'assistant': {
      const out = [];
      for (const part of event.message?.content ?? []) {
        if (part?.type === 'text' && part.text?.trim()) out.push({ kind: 'say', text: clip(part.text, max) });
        if (part?.type === 'tool_use') out.push({ kind: 'tool', tool: String(part.name ?? ''), text: clip(toolTarget(part.input), max) });
      }
      return out.length ? out : null;
    }
    case 'user': {
      const out = [];
      for (const part of event.message?.content ?? []) {
        if (part?.type === 'tool_result' && part.is_error) out.push({ kind: 'error', text: clip(resultText(part.content), max) });
      }
      return out.length ? out : null;
    }
    case 'result': {
      const denied = (event.permission_denials ?? []).length;
      const text = `${event.is_error ? '오류로 끝남' : '끝남'}${denied ? ` · 거부된 도구 ${denied}번` : ''}`;
      return [{ kind: 'end', text }];
    }
    default:
      return null;
  }
}

/**
 * 로그 전체를 진행 줄 목록으로. 끝나지 않은 마지막 줄(쓰는 중)은 JSON 이 아니면 건너뛴다.
 * @param {string} text
 * @param {number} [max]
 */
export function progressLines(text, max = 200) {
  const rows = text.split('\n');
  const out = [];
  rows.forEach((row, i) => {
    const last = i === rows.length - 1;
    if (last && row.trim().startsWith('{')) {
      try {
        JSON.parse(row);
      } catch {
        return;
      }
    }
    const lines = progressLine(row, max);
    if (lines) out.push(...lines);
  });
  return out;
}

/** 거부된 도구 호출을 한 줄씩(예: "Bash: git fetch origin main") */
function denials(event) {
  return (event.permission_denials ?? []).map((d) => {
    const target = toolTarget(d?.tool_input);
    return `${d?.tool_name ?? '도구'}${target ? `: ${clip(target, 200)}` : ''}`;
  });
}

/**
 * 에이전트의 마지막 말. stream-json 이면 result 이벤트의 글(과 거부된 도구), 아니면 로그 끝부분.
 * @param {string} text 로그 전체
 * @param {number} [limit] 최대 글자
 */
export function agentMessage(text, limit = 4000) {
  const rows = text.trim().split('\n');
  for (let i = rows.length - 1; i >= 0; i--) {
    let event;
    try {
      event = JSON.parse(rows[i]);
    } catch {
      continue;
    }
    if (event?.type !== 'result') continue;
    const said = String(event.result ?? '').trim();
    const denied = denials(event);
    const body = [said, denied.length ? `거부된 도구:\n${denied.map((d) => `- ${d}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
    return body.length > limit ? `${body.slice(0, limit - 1)}…` : body;
  }
  // JSON 이 아닌 출력: 진행 이벤트는 빼고 끝부분만
  const plain = rows.filter((r) => !r.trim().startsWith('{')).join('\n').trim();
  return plain.length > limit ? `…${plain.slice(-limit)}` : plain;
}
