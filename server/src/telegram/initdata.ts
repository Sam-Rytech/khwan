// Validate Telegram Mini App initData server-side (gotcha #1: otherwise anyone can post fake orders).
// secret = HMAC_SHA256(key="WebAppData", msg=botToken)
// hash   = hex(HMAC_SHA256(key=secret, msg=data_check_string))
// data_check_string = all fields except `hash`, sorted by key, "k=v" joined by "\n".

import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TgUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

const MAX_AGE_S = 24 * 3600;

export function validateInitData(initData: string, botToken: string): { ok: true; user: TgUser } | { ok: false; reason: string } {
  if (!initData) return { ok: false, reason: 'missing initData' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { ok: false, reason: 'missing hash' };
  params.delete('hash');
  const dcs = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(dcs).digest();
  const given = Buffer.from(hash, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: 'bad hash' };
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_S) return { ok: false, reason: 'initData expired' };
  try {
    const user = JSON.parse(params.get('user') ?? '') as TgUser;
    if (!user?.id) return { ok: false, reason: 'no user' };
    return { ok: true, user };
  } catch {
    return { ok: false, reason: 'bad user json' };
  }
}

/** Test helper: build a correctly signed initData string. */
export function signInitData(user: TgUser, botToken: string, authDate = Math.floor(Date.now() / 1000)): string {
  const params = new URLSearchParams({ auth_date: String(authDate), query_id: 'test', user: JSON.stringify(user) });
  const dcs = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', createHmac('sha256', secret).update(dcs).digest('hex'));
  return params.toString();
}
