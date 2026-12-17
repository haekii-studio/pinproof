// 확장프로그램과 러너가 .pinproof/ 에서 주고받는 파일의 약속.
// 확장프로그램 쪽 정의는 packages/shared/src/runner.ts 에 있고, 두 값이 같은지는 확장프로그램 테스트(runnerProtocol.test.ts)가 확인한다.

/** 요청 · 상태 파일 형식이 바뀌면 올린다. 다르면 패널은 [보내기] 대신 [프롬프트 복사] 를 쓴다 */
export const RUNNER_PROTOCOL = 2;

/** .pinproof/ 아래 경로 */
export const REQUESTS_DIR = 'requests';
export const RUNNER_DIR = 'runner';
export const STATUS_FILE = 'status.json';
export const SESSION_FILE = 'session.json';
export const LOGS_DIR = 'logs';

/** 러너가 이 간격으로 상태 파일을 고친다. 패널은 이보다 넉넉히(RUNNER_STALE_MS) 지나면 끊긴 것으로 본다 */
export const HEARTBEAT_MS = 5000;
export const RUNNER_STALE_MS = 20000;

/**
 * 요청 상태: queued(패널이 만듦) → running(러너가 맡음) → done | incomplete | failed
 * done: 보낸 항목이 모두 완료 · incomplete: 에이전트는 정상으로 끝났지만 완료되지 않은 항목이 있음 · failed: 실행 오류
 * launched: 패널이 터미널 · Claude 앱으로 보낸 기록(러너는 처리하지 않는다)
 */
export const REQUEST_STATES = ['queued', 'running', 'done', 'incomplete', 'failed', 'launched'];

/** 패널이 만드는 프로젝트 표시(.pinproof/runner/project-id). 러너는 이 값으로 패널의 폴더가 디스크의 어디인지 찾는다 */
export const PROJECT_ID_FILE = 'project-id';

/** Chrome Native Messaging 으로 패널이 러너를 부를 때 쓰는 이름과, 부를 수 있는 확장프로그램(apps/extension/wxt.config.ts 의 key 로 고정한 ID) */
export const NATIVE_HOST = 'dev.pinproof.runner';
export const EXTENSION_ID = 'cjhefepniacmcgnhmfheajiiehbbiclo';
