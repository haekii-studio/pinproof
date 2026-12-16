#!/usr/bin/env node
// 주간 경쟁사 리서치: Gemini(Google 검색 그라운딩)로 유사 제품을 조사해 이슈 본문 마크다운을 만든다.
// 이슈를 만드는 일은 .github/workflows/weekly-research.yml 이 gh 로 한다. 이 스크립트는 파일만 쓴다.
//
// 환경 변수
//   GEMINI_API_KEY   (필수) Google AI Studio 에서 발급한 키
//   GEMINI_MODEL     모델 이름. 기본 gemini-flash-latest
//   RESEARCH_DATE    보고서 날짜(YYYY-MM-DD, KST). 기본 오늘(KST)
//   RESEARCH_FOCUS   이번 주 초점 한 줄. 비우면 기본 범위 전체
//   PREVIOUS_FILE    지난 보고서 본문이 담긴 파일. 없으면 첫 리서치로 본다
//   OUTPUT_FILE      결과를 쓸 파일. 기본 research-body.md
//   GEMINI_API_BASE  API 주소. 시험할 때만 바꾼다

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const PROMPT_FILE = new URL('../research/prompt.md', import.meta.url);
// GitHub 이슈 본문은 65,536자까지 받는다. 출처와 꼬리말을 붙일 자리를 남긴다
const MAX_BODY = 60_000;
const MAX_PREVIOUS = 12_000;

const apiKey = process.env.GEMINI_API_KEY?.trim();
if (!apiKey) {
  console.error('::error::GEMINI_API_KEY 시크릿이 없습니다. Settings > Secrets and variables > Actions 에 등록해 주세요.');
  process.exit(1);
}

const model = process.env.GEMINI_MODEL?.trim() || 'gemini-flash-latest';
const apiBase = process.env.GEMINI_API_BASE?.trim() || 'https://generativelanguage.googleapis.com/v1beta';
const date = process.env.RESEARCH_DATE?.trim() || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const focus = process.env.RESEARCH_FOCUS?.trim() || '따로 없음. 조사 범위 전체에서 고릅니다.';
const outputFile = process.env.OUTPUT_FILE?.trim() || 'research-body.md';

let previous = '첫 리서치입니다. 지난 보고서가 없습니다.';
const previousFile = process.env.PREVIOUS_FILE?.trim();
if (previousFile && existsSync(previousFile)) {
  const text = readFileSync(previousFile, 'utf8').trim();
  if (text) previous = text.length > MAX_PREVIOUS ? `${text.slice(0, MAX_PREVIOUS)}\n…(이하 생략)` : text;
}

const prompt = readFileSync(PROMPT_FILE, 'utf8')
  .replace(/^<!--[\s\S]*?-->\s*/, '')
  .replaceAll('{{DATE}}', date)
  .replaceAll('{{FOCUS}}', focus)
  .replaceAll('{{PREVIOUS}}', previous);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generate() {
  const url = `${apiBase}/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
  });

  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body,
      signal: AbortSignal.timeout(300_000),
    });
    if (res.ok) return res.json();

    const detail = await res.text();
    // 요청이 몰리거나 서버가 잠시 실패한 경우만 다시 시도한다. 키 · 모델 이름 오류는 바로 멈춘다
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 4) {
      const hint =
        res.status === 400 || res.status === 403
          ? ' GEMINI_API_KEY 값이 맞는지 확인해 주세요.'
          : res.status === 404
            ? ` 모델 이름(${model})이 맞는지 확인해 주세요. 저장소 변수 GEMINI_MODEL 로 바꿀 수 있습니다.`
            : '';
      console.error(`::error::Gemini API 가 ${res.status} 로 응답했습니다.${hint}`);
      console.error(detail.slice(0, 2000));
      process.exit(1);
    }
    const wait = 15_000 * 2 ** (attempt - 1);
    console.warn(`Gemini API ${res.status}. ${wait / 1000}초 뒤 다시 시도합니다(${attempt}/3).`);
    await sleep(wait);
  }
}

const data = await generate();
const candidate = data.candidates?.[0];
const text = (candidate?.content?.parts ?? [])
  .map((part) => part.text ?? '')
  .join('')
  .trim()
  // 모델이 답 전체를 코드 블록으로 감싸는 경우가 있다
  .replace(/^```(?:markdown|md)?\n([\s\S]*?)\n```$/, '$1')
  .trim();

if (!text) {
  console.error(`::error::Gemini 응답에 본문이 없습니다(finishReason: ${candidate?.finishReason ?? '없음'}).`);
  console.error(JSON.stringify(data).slice(0, 2000));
  process.exit(1);
}

const sources = [];
const seen = new Set();
for (const chunk of candidate.groundingMetadata?.groundingChunks ?? []) {
  const uri = chunk.web?.uri;
  if (!uri || seen.has(uri)) continue;
  seen.add(uri);
  const title = (chunk.web.title || uri).replace(/[[\]]/g, '');
  sources.push(`- [${title}](${uri})`);
}

const footer = [
  '',
  '---',
  '',
  `_${date} 주간 경쟁사 리서치 · 모델 \`${model}\` · [실행 기록](${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID ?? ''})_`,
  '',
  '_AI 가 검색 결과로 쓴 초안입니다. 가격과 기능은 링크에서 다시 확인한 뒤 결정해 주세요. 추천 기능은 이 이슈의 하위 이슈로 나눠 진행합니다._',
].join('\n');

let main = text;
const sourceBlock = sources.length ? `\n\n## 출처\n\n${sources.join('\n')}` : '';
if (main.length + sourceBlock.length + footer.length > MAX_BODY) {
  main = `${main.slice(0, MAX_BODY - sourceBlock.length - footer.length - 20)}\n\n…(길이 제한으로 생략)`;
}

writeFileSync(outputFile, `${main}${sourceBlock}\n${footer}\n`);
console.log(`${outputFile} 에 썼습니다(${main.length}자, 출처 ${sources.length}개, 모델 ${model}).`);
