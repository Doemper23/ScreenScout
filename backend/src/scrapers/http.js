// Polite HTTP layer: identifies itself, obeys robots.txt, rate-limits per host.

import { UA } from './core.js';

/** Minimal robots.txt parser: returns a function (path) => allowed for our UA. */
export function parseRobots(text, ua = 'MoziScannerBot') {
  if (!text || /<\s*(html|!doctype)/i.test(text)) return () => true; // not a real robots.txt
  const groups = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
    } else if ((key === 'disallow' || key === 'allow') && cur) {
      cur.rules.push({ allow: key === 'allow', pattern: val });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && ua.toLowerCase().includes(a)));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  const rules = use.flatMap((g) => g.rules).filter((r) => r.pattern !== '');
  const toRe = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  const compiled = rules.map((r) => ({ ...r, re: toRe(r.pattern), len: r.pattern.length }));
  return (path) => {
    let best = null;
    for (const r of compiled) if (r.re.test(path) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
    return best ? best.allow : true;
  };
}

export function createFetcher({ delayMs = 1000, fetchImpl = globalThis.fetch, timeoutMs = 30000 } = {}) {
  const robots = new Map();
  const lastHit = new Map();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function throttle(host) {
    const wait = (lastHit.get(host) ?? 0) + delayMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());
  }

  async function raw(url, { encoding = 'utf-8' } = {}) {
    const u = new URL(url);
    await throttle(u.host);
    const res = await fetchImpl(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return new TextDecoder(encoding).decode(new Uint8Array(await res.arrayBuffer()));
  }

  async function allowed(url) {
    const u = new URL(url);
    if (!robots.has(u.host)) {
      let allowFn = () => true;
      try { allowFn = parseRobots(await raw(`${u.protocol}//${u.host}/robots.txt`, { encoding: 'latin1' })); } catch { /* no robots.txt */ }
      robots.set(u.host, allowFn);
    }
    return robots.get(u.host)(u.pathname + u.search);
  }

  /** Fetch text; refuses URLs disallowed by robots.txt. */
  return async function fetchText(url, opts = {}) {
    if (!(await allowed(url))) throw new Error(`robots.txt disallows ${url}`);
    return raw(url, opts);
  };
}
