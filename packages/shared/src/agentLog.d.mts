/** 에이전트 진행 한 줄. start: 시작 · say: 에이전트의 말 · tool: 도구 호출 · error: 도구 오류 · 거부 · end: 끝 · raw: JSON 이 아닌 출력 */
export interface ProgressLine {
  kind: 'start' | 'say' | 'tool' | 'error' | 'end' | 'raw';
  /** kind 가 tool 일 때 도구 이름(Read, Edit, Bash …) */
  tool?: string;
  text: string;
}

export function progressLine(raw: string, max?: number): ProgressLine[] | null;
export function progressLines(text: string, max?: number): ProgressLine[];
export function agentMessage(text: string, limit?: number): string;
