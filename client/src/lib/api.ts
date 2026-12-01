// Shared transport layer matching cleverhumanizer.ai csrf.js + ToolHandoff contracts

let csrfToken: string | null = null;
let clientFingerprint: string | null = null;

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getGuestAccessToken(): string {
  const key = 'aih-guest-access-token';
  try {
    let existing = sessionStorage.getItem(key);
    if (!existing || !/^[A-Za-z0-9_-]{43}$/.test(existing)) {
      existing = randomBase64Url(32);
      sessionStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return randomBase64Url(32);
  }
}

export function getClientFingerprint(): string {
  if (clientFingerprint) return clientFingerprint;
  const key = 'clever-fp';
  try {
    let fp = localStorage.getItem(key);
    if (!fp) {
      fp = randomBase64Url(16);
      localStorage.setItem(key, fp);
    }
    clientFingerprint = fp;
    return fp;
  } catch {
    clientFingerprint = randomBase64Url(16);
    return clientFingerprint;
  }
}

export async function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const res = await fetch('/csrf-token', { credentials: 'include' });
  const data = (await res.json()) as { token?: string };
  csrfToken = data.token || '';
  return csrfToken;
}

export async function apiFetch<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const token = await ensureCsrfToken();
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  if (token) headers.set('X-CSRF-TOKEN', token);
  headers.set('X-Guest-Access-Token', getGuestAccessToken());
  headers.set('X-Client-Fingerprint', getClientFingerprint());

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!res.ok) {
    const errMsg = json?.error?.message || json?.message || json?.error || `Request failed (${res.status})`;
    const err = new Error(typeof errMsg === 'string' ? errMsg : 'Request failed') as Error & { status?: number; payload?: any };
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json as T;
}

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export interface DiffSegment {
  type: 'same' | 'ins';
  text: string;
}

export function computeWordDiff(original: string, rewritten: string): DiffSegment[] {
  const origWords = new Set(
    (original.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
  );
  const tokens = rewritten.match(/\S+|\s+/g) || [rewritten];
  return tokens.map((tok) => {
    if (/^\s+$/.test(tok)) return { type: 'same', text: tok };
    const clean = tok.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (!clean || origWords.has(clean)) {
      return { type: 'same', text: tok };
    }
    return { type: 'ins', text: tok };
  });
}

// ToolHandoff matching Clever AI Humanizer #tool-handoff=<base64url> fragment
export function encodeToolHandoff(text: string): string {
  const utf8 = new TextEncoder().encode(JSON.stringify({ text, at: Date.now() }));
  let bin = '';
  for (let i = 0; i < utf8.length; i++) bin += String.fromCharCode(utf8[i]);
  return '#tool-handoff=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeToolHandoff(hash: string): string | null {
  if (!hash || !hash.includes('tool-handoff=')) return null;
  try {
    const raw = hash.split('tool-handoff=')[1].split('&')[0];
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return typeof parsed?.text === 'string' ? parsed.text : null;
  } catch {
    return null;
  }
}

export async function pollJob<T = any>(
  statusUrl: string,
  opts: { intervalMs?: number; maxWaitMs?: number; shouldStop?: () => boolean } = {}
): Promise<T> {
  const interval = opts.intervalMs ?? 450;
  const deadline = Date.now() + (opts.maxWaitMs ?? 60000);

  while (Date.now() < deadline) {
    if (opts.shouldStop?.()) throw new Error('Cancelled');
    const payload = await apiFetch<any>(statusUrl);
    if (payload.status === 'completed' || payload.status === 'succeeded') return payload as T;
    if (payload.status === 'failed' || payload.status === 'cancelled') {
      throw new Error(payload?.error?.message || payload?.error || `Job ${payload.status}`);
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error('Request timed out. Please try again.');
}

