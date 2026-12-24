import test from 'node:test';
import assert from 'node:assert/strict';
import { clipFromQuery, rememberClip, visitorClip } from '../../src/game/clipVisitor.js';

const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
const CLIP = '?random=play&utm_source=line&utm_medium=broadcast&utm_campaign=jia1669_clips&utm_content=ep01';

test('only the clip campaign counts as a clip visitor', () => {
  assert.equal(clipFromQuery(CLIP), 'ep01');
  assert.equal(clipFromQuery('?utm_campaign=jia1669_clips'), 'unknown');
  assert.equal(clipFromQuery('?random=play&utm_campaign=other'), null);
  assert.equal(visitorClip, null);
});

test('the clip survives a stripped URL and gives way to a newer campaign', () => {
  const s = store();
  assert.equal(rememberClip(CLIP, s), 'ep01');
  assert.equal(rememberClip('', s), 'ep01');
  assert.equal(rememberClip('?utm_campaign=ads', s), null);
});
