#!/usr/bin/env node
// Chrome 이 켜는 Native Messaging 호스트. 메시지 하나를 받아 답하고 끝난다(chrome.runtime.sendNativeMessage).
// 표준 출력은 Chrome 에게 보내는 답만 쓴다. 다른 글을 쓰면 Chrome 이 연결을 끊는다.
import { decodeMessage, encodeMessage, handle } from '../src/native.mjs';

let buffer = Buffer.alloc(0);
let done = false;

const reply = (value) => {
  done = true;
  process.stdout.write(encodeMessage(value), () => process.exit(0));
};

process.stdin.on('data', (chunk) => {
  if (done) return;
  buffer = Buffer.concat([buffer, chunk]);
  let decoded;
  try {
    decoded = decodeMessage(buffer);
  } catch {
    reply({ ok: false, error: '요청을 읽지 못했습니다.' });
    return;
  }
  if (!decoded) return;
  try {
    reply(handle(decoded.message));
  } catch (e) {
    reply({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
process.stdin.on('end', () => {
  if (!done) process.exit(0);
});
