import type { RecordRound } from './record';

export type RecordType = '버그' | '수정 요청' | '확인 요청';
export const RECORD_TYPES: RecordType[] = ['버그', '수정 요청', '확인 요청'];

/** network 는 0.3.0 까지 담던 종류다. 새로 담지 않지만 이미 저장된 항목을 읽고 다시 쓰기 위해 남겨 둔다 */
export type EvidenceKind =
  'element' | 'container' | 'text' | 'region' | 'network' | 'paste';

export const KIND_LABEL: Record<EvidenceKind, string> = {
  element: '요소',
  container: '컨테이너',
  text: '텍스트',
  region: '영역',
  network: '네트워크',
  paste: '붙여넣기',
};

/** 프레임워크 어댑터가 감지한 경우에만 채워지는 보강 정보 */
export interface ComponentInfo {
  framework: string;
  /** 가까운 컴포넌트부터 바깥쪽 순서 */
  chain: string[];
  /** 이 DOM 요소를 만든 JSX 위치. 예: src/components/Card.tsx:42 */
  source?: string;
  /** 소스 위치가 변환된 코드 기준 근사값인지 */
  sourceApprox?: boolean;
}

export interface TableSummary {
  headers: string[];
  visibleRows: number;
}

/** 0.3.0 까지 담던 네트워크 항목의 호출 한 건(읽기 전용) */
export interface NetworkEntry {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  size: number;
  bodyPreview: string;
  route: string;
  time: number;
}

export interface RegionChild {
  selector: string;
  tag: string;
  text: string;
}

export type GapSide = 'top' | 'right' | 'bottom' | 'left';

/** 대상의 한 변에서 가장 가까운 이웃(없으면 부모 안쪽)까지의 거리 */
export interface ElementGap {
  side: GapSide;
  px: number;
  /** `<이웃 이름>` · `글자` · `부모` */
  to: string;
}

/** 담을 때 화면에 실제로 적용된 스타일. css 의 키는 CSS 속성 이름, 값은 브라우저가 계산한 그대로이고 기본값과 같은 것은 없다 */
export interface ElementStyle {
  /** 화면에 보인 크기(px) */
  width: number;
  height: number;
  css: Record<string, string>;
  /** 대상을 배치하는 부모. 자리에 영향을 주는 값만 */
  parent?: { tag: string; css: Record<string, string> };
  /** 0.5.0 까지 담은 항목에는 없다 */
  gaps?: ElementGap[];
}

/** 함께 고른 요소 하나. 첫 요소는 Evidence 자신이다 */
export type PickedElement = Pick<
  Evidence,
  | 'selector'
  | 'tag'
  | 'label'
  | 'text'
  | 'html'
  | 'style'
  | 'component'
  | 'table'
>;

export interface Evidence {
  /** 기록 건 안에서의 문자(A, B, …). 기본 카테고리에서는 비어 있음 */
  letter?: string;
  uid: string;
  kind: EvidenceKind;
  url: string;
  route: string;
  capturedAt: number;
  viewportWidth: number;
  /** 담을 때의 document.title */
  pageTitle?: string;
  note: string;
  /** element / container / text(감싸는 요소) / region 공통 */
  selector?: string;
  tag?: string;
  label?: string;
  text?: string;
  html?: string;
  /** 0.4.0 까지 담은 항목에는 없다 */
  style?: ElementStyle;
  component?: ComponentInfo;
  table?: TableSummary;
  /** element · container 전용: 한 메모로 함께 고른 나머지 요소(고른 순서, 요소 2 부터) */
  others?: PickedElement[];
  /** 함께 고른 요소 중 담을 때 화면 밖이라 스크린샷에 없는 것의 번호(1 부터) */
  unseen?: number[];
  /** text 전용 */
  quote?: { exact: string; prefix: string; suffix: string };
  /** region 전용 */
  rect?: { x: number; y: number; width: number; height: number };
  children?: RegionChild[];
  /** region 전용: 영역 안에 보이던 글자(화면 순서) */
  regionTexts?: string[];
  /** network 전용(예전 항목) */
  requests?: NetworkEntry[];
  /** paste 전용: 붙여넣은 텍스트 (이미지는 screenshot 필드에) */
  pastedText?: string;
  /** PNG data URL. 파일로 쓸 때 assets/<id>/<letter>.png 로 저장 */
  screenshot?: string;
  /**
   * 페이지 위 마커를 세울 자리. md 에는 쓰지 않는다.
   * element·container·text: 요소 안에서 클릭한 가로 위치(0~1, 마커는 요소 위 테두리에 선다)
   * region: 캡처 때의 페이지 좌표(rect + 스크롤)
   */
  anchor?: { x: number; y: number };
  /** 담을 때 대상이 보이던 화면 안 높이(px). 검수할 때 같은 위치로 스크롤해 찍는다. md 에는 쓰지 않는다 */
  viewTop?: number;
}

export interface BugRecord {
  id: number;
  title: string;
  type: RecordType;
  related: string;
  memo: string;
  created: string;
  /** 마지막으로 파일에 쓴 시각. 처리 기록보다 늦으면 처리 후 내용이 바뀐 것 */
  updated?: string;
  app: string;
  evidence: Evidence[];
}

/** .pinproof/ 폴더를 읽어 얻는 목록용 요약 */
export interface RecordSummary {
  id: number;
  title: string;
  type: string;
  evidenceCount: number;
  created: string;
  fileName: string;
  archived: boolean;
  hasResult: boolean;
  /** 기록을 만든 앱 주소(frontmatter app). 옛 기록처럼 없으면 undefined */
  app?: string;
}

/** 항목을 담을 기본 카테고리(지울 수 없음) */
export const DEFAULT_CATEGORY = '카테고리 없음';

/** 기본 카테고리의 예전 이름. 파일 · 브라우저에 남은 값을 읽을 때 DEFAULT_CATEGORY 로 맞춘다 */
export const LEGACY_DEFAULT_CATEGORIES: readonly string[] = ['미분류'];

export const normalizeCategory = (category: string): string =>
  LEGACY_DEFAULT_CATEGORIES.includes(category) ? DEFAULT_CATEGORY : category;

/** 대기: 아직 처리 안 됨 · 완료: 에이전트가 처리를 끝냄(사람이 검수에서 승인하면 보관한다) */
export type ItemStatus = '대기' | '완료';

/** 항목 하나 = md 하나(.pinproof/items/NNN.md). 카테고리로 묶고, 항목마다 처리 상태를 갖는다 */
export interface Item {
  id: number;
  category: string;
  status: ItemStatus;
  /** 프롬프트로 에이전트에게 넘긴 시각(마지막). 카테고리째 복사할 때 이미 넘긴 항목은 빼는 데 쓴다 */
  sent?: string;
  /** 검수에서 승인한 시각. 파일이 원본이고 편집용 모델에는 두지 않는다 */
  reviewed?: string;
  created: string;
  updated?: string;
  app: string;
  evidence: Evidence;
}

export type ItemEditField = 'note' | 'category' | 'sent';

export interface PendingItemSave {
  kind: 'item-save';
  revision?: string;
  item: Item;
  folder: FileSystemDirectoryHandle;
  create: boolean;
  fields?: ItemEditField[];
  error?: string;
}

/** items/ 폴더를 읽어 얻는 목록용 요약(frontmatter) */
export interface ItemSummary {
  id: number;
  category: string;
  status: ItemStatus;
  sent?: string;
  reviewed?: string;
  created: string;
  app?: string;
  kind?: EvidenceKind;
  page?: string;
  note: string;
  fileName: string;
  archived: boolean;
  hasResult: boolean;
}

/** 웹 아카이브 대시보드에서 .pinproof/items/*.md 전체를 파싱한 상세 모델 */
export interface ArchiveItemDetail extends ItemSummary {
  /** 항목 md 의 uid. 서버에 쌓인 넘김과 잇는다. 옛 항목에는 없다 */
  uid?: string;
  projectId: string;
  projectName: string;
  env?: 'local' | 'deployed';
  updated?: string;
  url?: string;
  reference?: string;
  selector?: string;
  /** 함께 고른 요소(요소 2 부터) */
  others?: { reference?: string; selector?: string }[];
  screenshotRelPath?: string;
  /** 브라우저 표시용 Blob URL 또는 Data URL */
  screenshotUrl?: string;
  /** frontmatter 및 처리 기록을 제외한 본문 마크다운 */
  evidenceMarkdown: string;
  /** ## 처리 기록 이하 마크다운 */
  resultMarkdown?: string;
  /** 원본 마크다운 전체 */
  rawMarkdown: string;
  /** AI가 이슈 단위로 묶은 식별자 (frontmatter issue / 처리 기록 내 이슈 키 / 자동 추론) */
  issueKey?: string;
  /** AI가 항목들을 하나로 묶은 기준 설명 */
  issueReason?: string;
  /** AI 처리 요약 한 줄 */
  resolutionSummary?: string;
  /** 수정된 파일 경로 목록 (처리 기록에서 추출) */
  touchedFiles: string[];
  /** 처리할 때마다 적용한 규칙과 검수 결과. 오래된 것부터. 처리 기록이 없으면 없다 */
  rounds?: RecordRound[];
}

export interface IssueCluster {
  issueKey: string;
  title: string;
  reason: string;
  projectId: string;
  projectName: string;
  /** 사람이 분류했던 원래 카테고리 목록 */
  humanCategories: string[];
  /** 이 이슈에 묶인 항목들 */
  items: ArchiveItemDetail[];
  /** 완료(보관 포함) 비율 0~100 */
  completionRate: number;
}

export interface ArchiveProject {
  id: string;
  name: string;
  categories: string[];
  items: ArchiveItemDetail[];
  lastLoadedAt: number;
}
