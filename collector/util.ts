import iso3 from './iso3.json' with { type: 'json' };

const USER_AGENT = 'ManufacturingCostIntelligence/0.1';
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** 一時的な失敗だけ、最大2回再試行する。4xxはすぐ失敗させる */
export async function fetchBytes(url: string, init: RequestInit = {}): Promise<Uint8Array> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(2000 * 2 ** attempt);
    try {
      const res = await fetch(url, {
        ...init,
        // Nodeの既定値「*」はOECDのサーバーが処理できず、HTTP 500になる
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en', ...init.headers },
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      last = new Error(`HTTP ${res.status}: ${url}`);
      if (res.status === 429) {
        // 呼び出し過多。短い待ち時間が示されたときだけ従い、それ以外は次回の更新に回す
        const wait = Number(res.headers.get('retry-after') ?? NaN);
        if (!(wait <= 30)) break;
        await sleep(wait * 1000);
      } else if (res.status < 500) break;
    } catch (e) {
      last = new Error(`接続失敗: ${url} (${(e as Error).cause ?? (e as Error).message})`);
    }
  }
  throw last;
}

export const fetchText = async (url: string, init?: RequestInit, encoding = 'utf-8') =>
  new TextDecoder(encoding).decode(await fetchBytes(url, init));

export const fetchJson = async (url: string, init?: RequestInit) => JSON.parse(await fetchText(url, init));

/** 引用符と改行に対応したCSV読み取り */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** 見出し付きCSVを、必要な列の存在を確認して読む */
export function parseCsvRecords(text: string, required: string[]): Record<string, string>[] {
  const [head, ...body] = parseCsv(text);
  const absent = required.filter(c => !head?.includes(c));
  if (!head || absent.length) throw new Error(`CSVの列が見つからない: ${absent.join(', ')}`);
  return body.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]!])));
}

export function toNumber(text: string): number {
  const n = Number(text.replace(/,/g, '').trim());
  if (text.trim() === '' || !Number.isFinite(n)) throw new Error(`数値として読めない: "${text}"`);
  return n;
}

export const alpha3to2 = (code: string): string | null => (iso3 as Record<string, string>)[code] ?? null;
