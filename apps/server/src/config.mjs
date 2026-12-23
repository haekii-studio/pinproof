// 환경 변수에서 설정을 읽고, 토큰을 데이터 폴더에 만든다. 변수 목록은 docs/architecture/server.md 에 있다.

import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DEFAULT_LIMITS, DEFAULT_WEB_ORIGINS } from './server.mjs';

export const TOKEN_FILE = 'token';
export const DB_FILE = 'pinproof.db';
/** 직접 넣는 토큰의 최소 길이 */
export const MIN_TOKEN_LENGTH = 24;

/** @param {NodeJS.ProcessEnv} env */
export function loadConfig(env = process.env) {
  const dataDir = resolve(env.PINPROOF_DATA_DIR || 'data');
  return {
    host: env.PINPROOF_HOST || '0.0.0.0',
    port: integer(env.PINPROOF_PORT, 8787, 'PINPROOF_PORT'),
    dataDir,
    dbPath: join(dataDir, DB_FILE),
    envToken: env.PINPROOF_TOKEN || '',
    trustProxy: env.PINPROOF_TRUST_PROXY === '1' || env.PINPROOF_TRUST_PROXY === 'true',
    webOrigins: origins(env.PINPROOF_WEB_ORIGINS, DEFAULT_WEB_ORIGINS, 'PINPROOF_WEB_ORIGINS'),
    /** 0 이면 지우지 않는다 */
    retentionDays: integer(env.PINPROOF_RETENTION_DAYS, 0, 'PINPROOF_RETENTION_DAYS'),
    limits: {
      maxBodyBytes: DEFAULT_LIMITS.maxBodyBytes,
      windowMs: DEFAULT_LIMITS.windowMs,
      requestsPerAddress: integer(env.PINPROOF_RATE_PER_ADDRESS, DEFAULT_LIMITS.requestsPerAddress, 'PINPROOF_RATE_PER_ADDRESS'),
      eventsPerInstall: integer(env.PINPROOF_RATE_PER_INSTALL, DEFAULT_LIMITS.eventsPerInstall, 'PINPROOF_RATE_PER_INSTALL'),
    },
  };
}

/**
 * 쓸 토큰을 정한다. PINPROOF_TOKEN 이 있으면 그것을, 없으면 데이터 폴더의 token 파일을, 그것도 없으면 새로 만든다.
 * @param {{ dataDir: string, envToken: string }} config
 * @param {{ rotate?: boolean }} [options] rotate 면 파일의 토큰을 새로 만든다
 * @returns {{ token: string, source: 'env' | 'file' | 'created' }}
 */
export function resolveToken({ dataDir, envToken }, { rotate = false } = {}) {
  if (envToken && !rotate) {
    if (envToken.length < MIN_TOKEN_LENGTH) throw new Error(`PINPROOF_TOKEN 은 ${MIN_TOKEN_LENGTH}자 이상이어야 합니다.`);
    return { token: envToken, source: 'env' };
  }
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, TOKEN_FILE);
  if (!rotate && existsSync(file)) {
    const token = readFileSync(file, 'utf8').trim();
    if (token.length >= MIN_TOKEN_LENGTH) return { token, source: 'file' };
  }
  const token = randomBytes(32).toString('base64url');
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return { token, source: 'created' };
}

/** @param {string | undefined} value @param {number} fallback @param {string} name */
function integer(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} 은 0 이상의 정수여야 합니다: ${value}`);
  return n;
}

/**
 * 쉼표로 나눈 웹 출처. 경로 · 와일드카드는 받지 않는다
 * @param {string | undefined} value @param {string[]} fallback @param {string} name
 */
function origins(value, fallback, name) {
  const list = (value ?? '').split(',').map((v) => v.trim().replace(/\/$/, '')).filter(Boolean);
  if (!list.length) return fallback;
  for (const v of list) {
    const url = URL.canParse(v) ? new URL(v) : null;
    if (!url || !/^https?:$/.test(url.protocol) || url.hostname.includes('*') || url.origin !== v) {
      throw new Error(`${name} 은 https://archive.example 같은 출처를 쉼표로 나눠 적어야 합니다: ${v}`);
    }
  }
  return list;
}
