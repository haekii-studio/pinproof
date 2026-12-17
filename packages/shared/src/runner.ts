// PinProof 확장프로그램과 러너(apps/runner)가 .pinproof/ 에서 주고받는 파일의 약속.
// 러너 쪽 정의는 apps/runner/src/protocol.mjs 에 있고, 두 값이 같은지는 확장프로그램 테스트(runnerProtocol.test.ts)가 확인한다.

/** 요청 · 상태 파일 형식이 바뀌면 올린다. 러너와 다르면 패널은 [보내기] 대신 [프롬프트 복사] 를 쓴다 */
export const RUNNER_PROTOCOL = 1;

/** .pinproof/ 아래 경로 */
export const REQUESTS_DIR = 'requests';
export const RUNNER_DIR = 'runner';
export const STATUS_FILE = 'status.json';
/** 패널이 만드는 프로젝트 표시. 러너는 이 값으로 패널의 폴더가 디스크의 어디인지 찾는다 */
export const PROJECT_ID_FILE = 'project-id';

/** Chrome Native Messaging 으로 부르는 러너 이름 */
export const NATIVE_HOST = 'dev.pinproof.runner';

/** 러너는 5초마다 상태 파일을 고친다. 이보다 넉넉히 지나면 끊긴 것으로 본다 */
export const RUNNER_STALE_MS = 20000;

/** queued(패널이 만듦) → running(러너가 맡음) → done | failed */
export type RunnerRequestState = 'queued' | 'running' | 'done' | 'failed';

/** .pinproof/requests/<id>.json. 패널은 만들기만 하고, 이후 상태는 러너가 고친다 */
export interface RunnerRequest {
  protocol: number;
  id: string;
  createdAt: string;
  category?: string;
  /** 처리할 항목 파일 이름(예: 013.md). 러너는 이 목록으로 프롬프트를 만든다 */
  items: string[];
  /** 앞 세션을 이어 가지 않고 새로 시작한다 */
  newSession?: boolean;
  state: RunnerRequestState;
  agent?: string;
  startedAt?: string;
  finishedAt?: string;
  exitCode?: number | null;
  error?: string;
  /** .pinproof/ 기준 로그 경로 */
  log?: string;
  /** 처리한 에이전트 세션 */
  sessionId?: string;
  /** 에이전트가 끝난 뒤 status 가 완료인 항목 / 아닌 항목. 프로세스가 정상으로 끝나도 권한 거부 · 질문으로 멈췄으면 incomplete 에 남는다 */
  completed?: string[];
  incomplete?: string[];
  /** 에이전트 출력의 끝부분(헤드리스 에이전트의 마지막 응답) */
  message?: string;
  /** 터미널에서 이 세션을 대화형으로 이어 여는 명령 */
  resumeCommand?: string;
}

/**
 * 이 항목이 든 가장 최근 요청이 끝났는데 항목이 완료되지 않았으면 그 요청. 아니면 undefined.
 * requests 는 최근 것부터(listRunnerRequests 의 순서).
 */
export function stoppedRequestFor(requests: RunnerRequest[], fileName: string): RunnerRequest | undefined {
  const latest = requests.find((r) => r.items.includes(fileName));
  if (!latest) return undefined;
  if (latest.state === 'failed') return latest;
  if (latest.state === 'done' && latest.incomplete?.includes(fileName)) return latest;
  return undefined;
}

/** .pinproof/runner/status.json */
export interface RunnerStatus {
  protocol: number;
  version: string;
  agent: string;
  pid: number;
  updatedAt: string;
  /** 지금 처리 중인 요청 id */
  busy: string | null;
}

/** 러너가 켜져 있고 이 확장프로그램과 같은 형식을 쓰는지 */
export function isRunnerReady(status: RunnerStatus | null, now = Date.now()): status is RunnerStatus {
  if (!status || status.protocol !== RUNNER_PROTOCOL) return false;
  const at = Date.parse(status.updatedAt);
  return Number.isFinite(at) && now - at < RUNNER_STALE_MS;
}

export function newRunnerRequest(items: string[], category: string | undefined, now = new Date()): RunnerRequest {
  // 파일 이름이 곧 만든 순서가 되도록 시각을 앞에 둔다
  const id = `${now.toISOString().replace(/[-:.]/g, '').replace('T', '-').slice(0, 15)}-${Math.random().toString(36).slice(2, 8)}`;
  return { protocol: RUNNER_PROTOCOL, id, createdAt: now.toISOString(), category, items, state: 'queued' };
}

/** 러너(Native Messaging)에 보내는 메시지 */
export type RunnerHostMessage = { type: 'hello'; projectId?: string } | { type: 'link'; projectId: string; folderName: string };

/** 러너의 답. linked: 이 프로젝트가 러너에 연결되어 있는지, path: 연결한 폴더 */
export type RunnerHostReply =
  | { ok: true; version: string; protocol: number; agent: string; linked: boolean; path?: string }
  | { ok: false; error: string; cancelled?: boolean };
