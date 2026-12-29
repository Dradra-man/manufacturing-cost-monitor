import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { verify } from '../check-db.ts';
import { Store } from '../db.ts';

test('保存前の検査: 減少、空、破損を拒否する', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mci-'));
  const make = (name: string, periods: number) => {
    const path = join(dir, name), { db } = new Store(path);
    db.exec(`INSERT INTO sources VALUES ('t','t','','','',1);
      INSERT INTO series VALUES ('a','a','a','material','JP','price','円','JPY',NULL,'M','',NULL,'t','','','d')`);
    for (let i = 1; i <= periods; i++) db.exec(`INSERT INTO observations VALUES ('a','2026-0${i}-01','2026-0${i}-28',1,'ok',NULL,'x')`);
    db.close();
    return path;
  };
  try {
    const two = make('two', 2), three = make('three', 3), none = make('none', 0), broken = join(dir, 'broken');
    writeFileSync(broken, 'not a database');
    assert.match(verify(two, three), /2件 -> 3件/);
    assert.match(verify(two, two), /合格/);
    assert.match(verify(join(dir, 'absent'), two), /初回/);
    assert.throws(() => verify(three, two), /減っている/);
    assert.throws(() => verify(two, none), /1件もない/);
    assert.throws(() => verify(two, broken));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
