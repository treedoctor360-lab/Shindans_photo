// カルテの写真：足りない写真（目安）と、見る用の小さい写真のサーバーへの受け渡し（架空の木・架空の写真）
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import cfgJson from './fixtures/sample-config.json';
import { blankTree } from '../src/core/tree.js';
import { photoNeed } from '../src/core/photoNeed.js';
import { idbReset } from '../src/store/idb.js';
import { putKPhotoData, saveKPhotos } from '../src/store/kphotos.js';
import { allocParts, getPhotoView, photosByTree, putPhotoView, splitPacks } from '../src/store/kphotoView.js';
import { groupKey } from '../src/core/groups.js';
import { simpleKey } from '../src/store/surveys.js';
import { makeFakeGas } from './helpers/fakeGas.js';

const slots = [
  { key: 'full', label: '全景', range: 'G2:H8', full: true },
  { key: 'p1', label: '写真1', range: 'A12:B14', caption: 1 },
  { key: 'p2', label: '写真2', range: 'C12:D14', caption: 2 },
];
const cfg = { ...structuredClone(cfgJson), karte: { photos: { slots } } };
const info = { siteType: 'street', routeName: '試験通り' };
const tree = (no, o = {}) => blankTree({ id: `t${no}`, treeNo: String(no), ...info, species: 'テストノキ', vigor: '健', done: true, ...o });
const filled = (o) => slots.map((slot) => ({ slot, photo: o[slot.key] ? { id: slot.key } : null, caption: o[slot.key] || '' }));

describe('足りない写真（目安）', () => {
  it('全景がなければ全景、弱点の写真の数が足りなければ見出しに名前のない写真を出す', () => {
    const t = tree(1, { decay: '有', deadBranch: '有' });
    expect(photoNeed(t, cfg, filled({})).missing).toEqual(['全景', '枯れ枝', '腐朽']);
    expect(photoNeed(t, cfg, filled({ full: '全景', p1: '枯枝' })).missing).toEqual(['腐朽']); // 「枯枝」は「枯れ枝」と同じ
    expect(photoNeed(t, cfg, filled({ full: '全景', p1: '枯れ枝', p2: '腐朽' })).missing).toEqual([]);
    expect(photoNeed(t, cfg, filled({ full: '全景', p1: 'その他' })).missing).toEqual(['枯れ枝']); // 枠が1つ足りない
  });
  it('枠の数より撮る写真が多いときは、枠が埋まれば足りている', () => {
    const t = tree(1, { decay: '有', deadBranch: '有', fungus: '有' });
    expect(photoNeed(t, cfg, filled({ full: '全景', p1: 'a', p2: 'b' })).missing).toEqual([]);
  });
  it('見出しで当てられないときは枚数で知らせる。伐採済み・樹勢がまだの木は求めない', () => {
    const t = tree(1, { decay: '有' });
    const f = filled({ full: '全景' });
    expect(photoNeed(t, cfg, f).missing).toEqual(['腐朽']);
    expect(photoNeed(tree(2, { vigor: '' }), cfg, []).missing).toEqual([]);
    expect(photoNeed(tree(3, { felled: true, decay: '有' }), { ...cfg, felled: {} }, []).missing).toEqual([]);
    expect(photoNeed(t, { ...cfg, karte: undefined }, []).missing).toEqual([]);
  });
});

describe('見る用の写真の束', () => {
  it('束は大きさの目安で分ける（1枚で超えるものはその1枚で1束）', () => {
    const item = (n) => ({ b64: 'x'.repeat(n) });
    expect(splitPacks([item(100), item(100), item(100)], 700).map((p) => p.length)).toEqual([2, 1]);
    expect(splitPacks([item(1000), item(10)], 500).map((p) => p.length)).toEqual([1, 1]);
    expect(splitPacks([], 500)).toEqual([]);
  });
  it('束の番号は前の番号を使い回し、足りなければ新しい番号', () => {
    expect(allocParts([], 2, 1)).toEqual({ ids: [1, 2], next: 3 });
    expect(allocParts([4, 7], 3, 5)).toEqual({ ids: [4, 7, 8], next: 9 });
    expect(allocParts([4, 7], 1, 9)).toEqual({ ids: [4], next: 9 });
  });
});

describe('サーバーに置いて、ほかの端末で受け取る', () => {
  beforeEach(() => idbReset());
  const server = { url: 'https://example.invalid/exec', pass: 'ひみつ', deviceId: 'pc' };

  it('枠に選んだ写真だけを小さくして置き、受け取った端末では木ごとに見られる（取り込んだ写真があればそちらを使う）', async () => {
    const gas = makeFakeGas();
    const t1 = tree(1, { decay: '有' });
    const t2 = tree(2);
    const state = { trees: [t1, t2] };
    const g = groupKey(t1, cfg);
    // 写真：番号の写真 → 1番の全景（縦）と腐朽、番号の写真 → 2番の全景
    const p = (id, o) => ({ id, name: `${id}.jpg`, shotAt: `2099-01-01T00:00:0${o.n}`, w: o.w || 40, h: o.h || 30, number: !!o.number });
    const photos = [p('n1', { n: 1, number: true }), p('a', { n: 2, w: 30, h: 40 }), p('b', { n: 3 }), p('c', { n: 4 }), p('n2', { n: 5, number: true }), p('d', { n: 6, w: 30, h: 40 })];
    for (const x of photos) await putKPhotoData(x.id, { data: new Uint8Array([1, 2, x.id.charCodeAt(0)]).buffer, thumb: new Uint8Array([9]).buffer });
    await saveKPhotos(g, { photos, picks: { [simpleKey(t1, cfg)]: { p1: { id: 'b', caption: '腐朽' } } } });

    const local = await photosByTree(state, g, cfg);
    expect(local.source).toBe('local');
    expect(local.byTree[simpleKey(t1, cfg)].map((x) => x.slot.key)).toEqual(['full', 'p1']); // c は選んでいないので入らない

    const shrunk = [];
    const r = await putPhotoView(server, state, cfg, [g], { shrink: async (d, px) => (shrunk.push(px), d), fetchFn: gas.fetchFn, now: 'T1' });
    expect(r).toEqual({ groups: 1, photos: 3 });
    expect(shrunk).toEqual([480, 480, 480]);

    // 受け取る端末（取り込んだ写真がない）
    await saveKPhotos(g, { photos: [], picks: {} });
    const got = await getPhotoView({ ...server, deviceId: 'phone' }, { fetchFn: gas.fetchFn });
    expect(got).toEqual({ groups: 1, photos: 3, total: 3 });
    const view = await photosByTree(state, g, cfg);
    expect(view.source).toBe('server');
    const one = view.byTree[simpleKey(t1, cfg)];
    expect(one.map((x) => [x.slot.key, x.caption])).toEqual([['full', ''], ['p1', '腐朽']]);
    expect([...new Uint8Array(await one[1].thumb())]).toEqual([1, 2, 'b'.charCodeAt(0)]);
    expect(view.byTree[simpleKey(t2, cfg)].map((x) => x.slot.key)).toEqual(['full']);
    // 変わっていなければ受け取り直さない
    expect(await getPhotoView(server, { fetchFn: gas.fetchFn })).toEqual({ groups: 0, photos: 0, total: 3 });
  });

  it('サーバーが写真の束を受け取れる種類か（古いサーバーは断る）', () => {
    const { lib } = makeFakeGas();
    expect(['kphotoIndex', 'kphotos:k1', 'kphotos:k12345'].every(lib.isFileKind)).toBe(true);
    expect(['kphotos:', 'kphotos:k', 'kphotos:k123456', 'kphotos:../x', 'kphotosk1'].some(lib.isFileKind)).toBe(false);
  });
});
