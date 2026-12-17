// 확장프로그램과 러너가 .pinproof/ 에서 주고받는 파일의 약속.
// 확장프로그램 쪽 정의는 packages/shared/src/runner.ts 에 있고, 두 값이 같은지는 확장프로그램 테스트(runnerProtocol.test.ts)가 확인한다.

/** 요청 · 상태 파일 형식이 바뀌면 올린다. 다르면 패널은 [보내기] 대신 [프롬프트 복사] 를 쓴다 */
export const RUNNER_PROTOCOL = 1;

/** .pinproof/ 아래 경로 */
export const REQUESTS_DIR = 'requests';
export const RUNNER_DIR = 'runner';
export const STATUS_FILE = 'status.json';
export const SESSION_FILE = 'session.json';
export const LOGS_DIR = 'logs';

/** 러너가 이 간격으로 상태 파일을 고친다. 패널은 이보다 넉넉히(RUNNER_STALE_MS) 지나면 끊긴 것으로 본다 */
export const HEARTBEAT_MS = 5000;
export const RUNNER_STALE_MS = 20000;

/** 요청 상태: queued(패널이 만듦) → running(러너가 맡음) → done | failed */
export const REQUEST_STATES = ['queued', 'running', 'done', 'failed'];
