// 테스트용 에이전트: 받은 인자를 기록하고, FAKE_AGENT_COMPLETE 에 적은 항목(쉼표로 구분)을 완료로 바꾼 뒤, FAKE_AGENT_EXIT 로 끝난다
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync('.pinproof/fake-agent-calls.jsonl', `${JSON.stringify({ args, cwd: process.cwd() })}\n`);
for (const name of (process.env.FAKE_AGENT_COMPLETE ?? '').split(',').filter(Boolean)) {
  const file = `.pinproof/items/${name}`;
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^status: .*$/m, 'status: 완료'));
}
console.log(process.env.FAKE_AGENT_SAY ?? 'fake agent ran');
process.exit(Number(process.env.FAKE_AGENT_EXIT ?? 0));
