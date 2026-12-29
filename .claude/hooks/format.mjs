/**
 * Claude Code 가 파일을 고친 직후 그 파일의 형식을 .prettierrc 에 맞춘다(.claude/settings.json 의 PostToolUse).
 * TS · TSX · CSS 만 보고, 설치 전이거나 문법이 깨진 파일이면 그대로 둔다. 빠진 것은 PR 의 형식 검사가 잡는다.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
try {
  const file = path.resolve(JSON.parse(readFileSync(0, 'utf8')).tool_input.file_path);
  if (/\.(ts|tsx|css)$/.test(file) && file.startsWith(root)) {
    const prettier = await import('prettier');
    const info = await prettier.getFileInfo(file, { ignorePath: path.join(root, '.prettierignore') });
    if (!info.ignored) {
      const before = readFileSync(file, 'utf8');
      const after = await prettier.format(before, { ...(await prettier.resolveConfig(file)), filepath: file });
      if (after !== before) writeFileSync(file, after);
    }
  }
} catch {
  // 형식을 맞추지 못해도 Claude 의 작업을 막지 않는다
}
