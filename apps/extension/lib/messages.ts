import { Evidence, EvidenceKind, NetworkEntry } from './types';

export type PickMode = 'element' | 'text' | 'region';

/** 사이드 패널 → content script (chrome.tabs.sendMessage) */
export type ToContent =
  | { type: 'bn:start'; mode: PickMode }
  | { type: 'bn:stop' }
  | { type: 'bn:flash'; selector: string; uid?: string }
  | { type: 'bn:network' }
  | { type: 'bn:ping' }
  | { type: 'bn:recapture'; target: RecaptureTarget };

/** bn:ping 의 답. page 는 문서를 새로 읽을 때마다 달라진다 */
export interface PingReply {
  mode: PickMode | null;
  url: string;
  page: number;
  ready: boolean;
}

/** 검수할 때 다시 찍을 자리 */
export interface RecaptureTarget {
  url: string;
  selector?: string;
  tag?: string;
  /** text 전용. 앞뒤 문맥은 편집용 원본에만 있다 */
  quote?: { exact: string; prefix?: string; suffix?: string };
  /** 담을 때 요소에 있던 글자. 위치만으로 찾은 요소가 같은 것인지 볼 때 쓴다 */
  text?: string;
  viewTop?: number;
  region?: { rect: { x: number; y: number; width: number; height: number }; anchor: { x: number; y: number }; children: string[] };
}

/** 다시 찍은 화면. 담을 때와 얼마나 같은 조건인지 함께 알린다 */
export interface RecapturedShot {
  ok: true;
  dataUrl: string;
  /** 그림 안에서 담은 대상의 자리(화소). 나머지는 둘레 여백이다 */
  inner: { left: number; top: number; width: number; height: number };
  viewportWidth: number;
  /** text 전용: 지금 글자. 못 찾아 감싸던 요소를 찍었으면 없다 */
  text?: string;
  /** 담을 때와 화면 안 같은 높이에서 찍었는지. 아니면 창 가장자리에서 잘린 정도가 다를 수 있다 */
  aligned: boolean;
  /** 기다리는 동안 화면이 멈췄는지(요청과 애니메이션 포함) */
  settled: boolean;
  /** 위치로만 찾았는데 글자가 전혀 겹치지 않아, 다른 요소일 수 있음 */
  doubtful: boolean;
}

/**
 * moved: 다른 화면이 열림, missing: 요소가 없음, place: 같은 자리로 스크롤할 수 없음,
 * capture: Chrome 이 촬영을 거절함(detail)
 */
export type RecaptureResult =
  | RecapturedShot
  | { ok: false; reason: 'moved' | 'missing' | 'place' | 'capture'; detail?: string };

/**
 * 사이드 패널 ↔ content script 포트. 패널이 열려 있는 동안만 이어져 있고,
 * content script는 포트가 있을 때만 페이지 위 툴바·마커를 보여준다.
 */
export const PANEL_PORT = 'pinproof-panel';

/** 페이지 위 마커 하나 = 대기 중인 항목 하나 */
export interface MarkerInfo {
  uid: string;
  /** 항목 번호(#13) */
  num: number;
  category: string;
  kind: EvidenceKind;
  /**
   * 담은 화면의 주소(경로 + ?쿼리 + #해시). 마커는 지금 주소가 이것과 같을 때만 보인다.
   * 경로만 비교하면 ?tab= 처럼 쿼리로 바뀌는 화면에서 다른 탭의 마커가 엉뚱한 요소에 붙는다.
   */
  page: string;
  note: string;
  selector?: string;
  anchor?: { x: number; y: number };
  label?: string;
  tag?: string;
  /** text 전용: 담은 글자 */
  quote?: string;
  rect?: { width: number; height: number };
  component?: string;
  source?: string;
}

export interface OverlayState {
  /** 마지막에 쓴 카테고리(담기 팝오버에서 미리 골라 둔다)와 고를 수 있는 카테고리 */
  category: string;
  categories: string[];
  /** 다음에 담으면 붙을 번호(팝오버 임시 마커). 폴더 연결 전이면 null */
  nextNumber: number | null;
  markers: MarkerInfo[];
}

/** 패널 → content (포트) */
export type PortToContent = { type: 'bn:state'; state: OverlayState };

/** 페이지 위 편집 팝오버에서 고친 내용 (content → 패널) */
export type EvidenceEdit = { action: 'note'; note: string } | { action: 'delete' };

export interface NetworkSnapshot {
  url: string;
  route: string;
  viewportWidth: number;
  entries: NetworkEntry[];
}

/** content script → 사이드 패널 (chrome.runtime.sendMessage) */
export type ToPanel =
  /** category: 담기 팝오버에서 고른 카테고리. 없으면(네트워크 담기) 마지막에 쓴 카테고리 */
  | { type: 'bn:captured'; evidence: Evidence; category?: string }
  | { type: 'bn:mode'; mode: PickMode | null }
  | { type: 'bn:hello'; url: string }
  | { type: 'bn:edit'; uid: string; edit: EvidenceEdit };

/** 검수용 화면을 찍는 동안 패널이 background 와 이어 두는 포트. 끊기면(끝남·패널 닫힘) 앱 탭을 원래 주소로 되돌린다 */
export const REVIEW_PORT = 'pinproof-review-run';
export type ReviewPortMessage = { tabId: number; url: string };

/** 패널과 검수 탭이 서로 목록을 다시 읽으라고 알리는 BroadcastChannel */
export const REVIEW_CHANNEL = 'pinproof-review';

/** bn:screenshot 오류: 찍으려는 탭이 지금 보이는 탭이 아님 */
export const HIDDEN_TAB = 'PINPROOF_HIDDEN_TAB';

/** content script → background */
export type ToBackground =
  | { type: 'bn:screenshot' }
  /** 사이트를 켜거나 끈 뒤, 그 사이트의 스크립트 등록을 맞출 때까지 기다린다(그다음 탭을 새로고침) */
  | { type: 'bn:sync-sites' };

/** isolated world ↔ MAIN world (window.postMessage) */
export const BRIDGE_KEY = '__pinproof_bridge__';
export type BridgeRequest =
  | { key: typeof BRIDGE_KEY; dir: 'req'; id: string; op: 'component'; target: string }
  | { key: typeof BRIDGE_KEY; dir: 'req'; id: string; op: 'network'; route: string }
  | { key: typeof BRIDGE_KEY; dir: 'req'; id: string; op: 'pending' };
export type BridgeResponse = { key: typeof BRIDGE_KEY; dir: 'res'; id: string; data: unknown };
export const TARGET_ATTR = 'data-pinproof-target';
