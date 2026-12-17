// 테스트용 에이전트: 받은 인자를 기록하고, FAKE_AGENT_COMPLETE 에 적은 항목(쉼표로 구분)을 완료로 바꾼 뒤, FAKE_AGENT_EXIT 로 끝난다.
// FAKE_AGENT_STREAM 이면 Claude Code 의 stream-json 처럼 이벤트를 한 줄씩 내고, FAKE_AGENT_SLEEP(ms) 동안 처리 중으로 머문다
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync('.pinproof/fake-agent-calls.jsonl', `${JSON.stringify({ args, cwd: process.cwd() })}\n`);
const say = process.env.FAKE_AGENT_SAY ?? 'fake agent ran';
const stream = Boolean(process.env.FAKE_AGENT_STREAM);
const emit = (event) => console.log(JSON.stringify(event));
if (stream) {
  emit({ type: 'system', subtype: 'init', model: 'fake-model' });
  emit({ type: 'assistant', message: { content: [{ type: 'text', text: '항목을 읽겠습니다.' }, { type: 'tool_use', name: 'Read', input: { file_path: '.pinproof/items/013.md' } }] } });
}
const finish = () => {
  for (const name of (process.env.FAKE_AGENT_COMPLETE ?? '').split(',').filter(Boolean)) {
    const file = `.pinproof/items/${name}`;
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^status: .*$/m, 'status: 완료'));
  }
  if (stream) emit({ type: 'result', subtype: 'success', is_error: false, result: say, permission_denials: [] });
  else console.log(say);
  process.exit(Number(process.env.FAKE_AGENT_EXIT ?? 0));
};
const sleep = Number(process.env.FAKE_AGENT_SLEEP ?? 0);
if (sleep) setTimeout(finish, sleep);
else finish();
