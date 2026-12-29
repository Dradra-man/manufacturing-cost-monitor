// 使い方: node collector/run.ts [--force] [--source=customs,nbs] [--db=data/mci.sqlite]
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { Store } from './db.ts';
import { applyPolicy } from './policy.ts';
import { sources } from './sources/index.ts';
import type { Source } from './types.ts';

const { values: opt } = parseArgs({
  options: {
    force: { type: 'boolean', default: false },
    source: { type: 'string' },
    db: { type: 'string', default: 'data/mci.sqlite' },
  },
});

const wanted = opt.source?.split(',');
const unknown = wanted?.filter(id => !sources.some(s => s.id === id)) ?? [];
if (unknown.length) {
  console.error(`情報源が存在しない: ${unknown.join(', ')}（指定可能: ${sources.map(s => s.id).join(', ')}）`);
  process.exit(2);
}

const dir = dirname(opt.db);
mkdirSync(dir, { recursive: true });
const store = new Store(opt.db);
for (const s of sources) store.registerSource(s);
const { removed, corrected } = applyPolicy(store.db);
if (removed || corrected) console.log(`公開条件の適用: ${removed}件を削除、${corrected}件を欠測に修正`);

const isDue = (s: Source) => {
  const last = store.lastSuccess(s.id);
  // 定期実行は数時間遅れることがある。日次の情報源が1日飛ばないよう、12時間の余裕を持たせる
  return !last || store.lacksDataset(s.id) || Date.now() - Date.parse(last) >= s.intervalDays * 86_400_000 - 12 * 3_600_000;
};
/** 提供元が呼び出しの抑制を求めている情報源は、手動更新でも間隔を空ける */
const tooSoon = (s: Source) => {
  const last = store.lastSuccess(s.id);
  return !!s.minHours && !!last && !store.lacksDataset(s.id) && Date.now() - Date.parse(last) < s.minHours * 3_600_000;
};
const targets = sources.filter(s => wanted ? wanted.includes(s.id) : opt.force || isDue(s)).filter(s => {
  if (!tooSoon(s)) return true;
  console.log(`省略 ${s.id}: 前回の取得から${s.minHours}時間以内`);
  return false;
});

async function collectOne(s: Source): Promise<boolean> {
  const startedAt = new Date().toISOString();
  try {
    const data = await s.collect({
      knownPeriods: id => store.knownPeriods(id),
      cacheDir: join(dir, 'cache', s.id),
      today: startedAt.slice(0, 10),
    });
    const rows = store.save(s, data, startedAt);
    store.logRun(s.id, startedAt, rows, data.warnings, null);
    const sec = ((Date.now() - Date.parse(startedAt)) / 1000).toFixed(0);
    console.log(`成功 ${s.id}: ${data.series.length}系列 ${rows}件 (${sec}秒)`);
    for (const w of data.warnings) console.log(`  注意 ${w}`);
    return true;
  } catch (e) {
    const message = (e as Error).message;
    store.logRun(s.id, startedAt, 0, [], message);
    console.error(`失敗 ${s.id}: ${message}（前回のデータを保持）`);
    // GitHub Actionsの結果画面に、失敗した情報源を表示する
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=取得失敗 ${s.id}::${message.replace(/\r?\n/g, ' ')}`);
    return false;
  }
}

if (!targets.length) console.log('更新時期の情報源はありません');
const results = await Promise.all(targets.map(collectOne));
// 一部の失敗は、プログラム自体の異常終了（1）と区別する
if (results.includes(false)) process.exitCode = 3;
