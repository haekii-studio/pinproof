import { execFileSync } from 'node:child_process';
import type { BuildCommit } from './lib/version';

/** 확장프로그램 빌드에 들어가는 경로. 문서나 웹사이트만 고쳤을 때 "수정됨" 이 붙지 않게 한다 */
const BUILD_INPUTS = [
  'apps/extension',
  'packages/shared',
  'package.json',
  'package-lock.json',
];

/** 저장소 루트의 커밋과 수정 여부를 읽는다. Git 이 없거나 Git 저장소가 아니면 null */
export function readBuildCommit(repoRoot: string): BuildCommit {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  try {
    // 압축 파일로 받은 소스를 다른 Git 저장소 안에 풀었으면, 그 바깥 저장소의 커밋을 쓰지 않는다
    if (git('rev-parse', '--show-prefix') !== '') return null;
    return {
      hash: git('rev-parse', '--short=7', 'HEAD'),
      dirty:
        git(
          'status',
          '--porcelain',
          '--untracked-files=normal',
          '--',
          ...BUILD_INPUTS,
        ) !== '',
    };
  } catch {
    return null;
  }
}
