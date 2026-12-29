import type { MeasuredStyle } from './styleDiff';
import { Evidence, EvidenceKind } from './types';

export type PickMode = 'element' | 'text' | 'region';

/** 사이드 패널 → content script (chrome.tabs.sendMessage) */
export type ToContent =
  | { type: 'bn:start'; mode: PickMode }
  | { type: 'bn:stop' }
  /** 팝오버에 쓰다 만 메모가 있거나 담은 것을 보내는 중인지 */
  | { type: 'bn:drafting' }
  /** selectors: 함께 고른 요소까지, 고른 순서대로 */
  | { type: 'bn:flash'; selectors: string[]; uid?: string }
  /** 검수: 담은 요소의 지금 스타일을 읽는다(답은 MeasureReply). 화면이 다 그려져 값이 멈출 때까지 기다린다 */
  | { type: 'bn:measure'; selector: string; tag?: string };

/** 담은 요소를 찾지 못했으면 null */
export type MeasureReply = { measured: MeasuredStyle | null };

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
  /** 함께 고른 나머지 요소. 마커는 첫 요소에만 선다 */
  others?: { selector?: string; label?: string; tag?: string }[];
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

/** 페이지 화면(뷰포트)의 크기. CSS px */
export type PageSize = { width: number; height: number };

/** content → 패널 (포트). 이어졌을 때와 창 크기가 바뀔 때마다 보낸다 */
export type PortToPanel = { type: 'bn:size'; size: PageSize };

/** 페이지 위 편집 팝오버에서 고친 내용 (content → 패널) */
export type EvidenceEdit =
  { action: 'note'; note: string } | { action: 'delete' };

/** content script → 사이드 패널 (chrome.runtime.sendMessage) */
export type ToPanel =
  /** category: 담기 팝오버에서 고른 카테고리. 없으면 마지막에 쓴 카테고리 */
  | { type: 'bn:captured'; evidence: Evidence; category?: string }
  | { type: 'bn:mode'; mode: PickMode | null }
  | { type: 'bn:hello'; url: string }
  | { type: 'bn:edit'; uid: string; edit: EvidenceEdit };

/** bn:screenshot 오류: 찍으려는 탭이 지금 보이는 탭이 아님 */
export const HIDDEN_TAB = 'PINPROOF_HIDDEN_TAB';

/** content script → background */
export type ToBackground =
  | { type: 'bn:screenshot' }
  /** 사이트를 켜거나 끈 뒤, 그 사이트의 스크립트 등록을 맞출 때까지 기다린다(그다음 탭을 새로고침) */
  | { type: 'bn:sync-sites' }
  /** 실행 중인 background 의 빌드 값(패널이 폴더의 새 빌드와 비교한다) */
  | { type: 'bn:build' };

/** 사이드 패널 → 숨은 문서(entrypoints/keeper). 이 앱 주소에 연결한 폴더의 핸들을 쥐고 있게 한다 */
export type ToKeeper = { type: 'bn:keep-folder'; origin: string };

/** isolated world ↔ MAIN world (window.postMessage) */
export const BRIDGE_KEY = '__pinproof_bridge__';
export type BridgeRequest = {
  key: typeof BRIDGE_KEY;
  dir: 'req';
  id: string;
  op: 'component';
  target: string;
};
export type BridgeResponse = {
  key: typeof BRIDGE_KEY;
  dir: 'res';
  id: string;
  data: unknown;
};
export const TARGET_ATTR = 'data-pinproof-target';
