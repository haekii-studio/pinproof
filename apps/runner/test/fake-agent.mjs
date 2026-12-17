// 테스트용 에이전트: 받은 인자를 기록하고, FAKE_AGENT_EXIT 로 끝난다
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync('.pinproof/fake-agent-calls.jsonl', `${JSON.stringify({ args, cwd: process.cwd() })}\n`);
console.log('fake agent ran');
process.exit(Number(process.env.FAKE_AGENT_EXIT ?? 0));
