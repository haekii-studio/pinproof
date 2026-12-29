/** 빌드한 시점의 Git 상태. Git 정보가 없는 소스(내려받은 압축 파일 등)로 빌드하면 null */
export type BuildCommit = { hash: string; dirty: boolean } | null;

/** 패널에 보이는 버전. 예: `0.2.0 · b80927f`, 커밋하지 않은 수정이 있으면 `0.2.0 · b80927f · 수정됨` */
export function versionLabel(version: string, commit: BuildCommit): string {
  if (!commit) return version;
  return [version, commit.hash, ...(commit.dirty ? ['수정됨'] : [])].join(
    ' · ',
  );
}
