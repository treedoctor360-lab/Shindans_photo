// カルテの写真を「見る」ための置き場所（設定 karte.photos があるとき）
//  写真のタブで取り込んだ写真（kphotos.js。カルテに貼る大きさ。取り込んだ端末の中だけ）とは別に、
//  カルテの枠に選んだ写真だけを小さくして（長い辺 480px）サーバーに置き、ほかの端末（スマホ）で受け取って見る。
//  ・カルテの出力は今までどおり、写真を取り込んだ端末（大きい写真）で行う。受け取った小さい写真はカルテに貼らない
//  ・サーバーの置き場所：要点 `kphotoIndex`（{ v, groups: { まとまりの鍵: { parts: [束の番号…], count, updated } }, next }）と、
//    写真の束 `kphotos:k番号`（{ v, group, items: [{ treeKey, slot, caption, name, b64 }] }。1つの束は約 3MB まで）
//  ・端末の置き場所：受け取った写真 `kphotoView:まとまりの鍵`（{ updated, items }）、受け取った要点 `kphotoViewIndex`
import { idbGet, idbPut } from './idb.js';
import { fromBase64, getFile, putFile, toBase64 } from './sync.js';
import { getKPhotoData, loadKPhotos } from './kphotos.js';
import { segmentsOf, slotPhotos } from '../core/kartePhotoPlan.js';
import { treesOfGroup } from '../core/groups.js';
import { toHalf } from '../core/text.js';
import { simpleKey } from './surveys.js';

export const VIEW_INDEX = 'kphotoIndex'; // サーバーの要点の種類
export const packKind = (n) => `kphotos:k${n}`; // サーバーの写真の束の種類
const viewKey = (group) => `kphotoView:${group}`;
const LOCAL_INDEX = 'kphotoViewIndex';
export const PACK_BYTES = 3 * 1024 * 1024; // 1つの束の大きさの目安（文字にした後）
export const VIEW_PX = 480; // サーバーに置く写真の長い辺

// まとまりの木の並び（写真の区切りに使う形）
export const groupTreeList = (state, group, cfg) =>
  treesOfGroup(state.trees, group, cfg)
    .filter((t) => !t.deleted)
    .map((t) => ({ key: simpleKey(t, cfg), treeNo: toHalf(t.treeNo).trim(), tree: t }));

// まとまりの写真を木ごとに。取り込んだ写真があればそれを、なければ受け取った写真を使う
//  返す形：{ source: 'local'｜'server'｜'', byTree: { 木の鍵: [{ slot, caption, name, id, thumb: () => ArrayBuffer, big: () => ArrayBuffer }] } }
//  （枠に入った写真だけ。枠の並びのまま）
export async function photosByTree(state, group, cfg) {
  const pc = cfg?.karte?.photos;
  if (!pc || !group) return { source: '', byTree: {} };
  const local = await loadKPhotos(group);
  if (local.photos.some((p) => !p.removed)) {
    const byTree = {};
    for (const seg of segmentsOf(local.photos, groupTreeList(state, group, cfg)).segments) {
      if (!seg.treeKey) continue;
      byTree[seg.treeKey] = slotPhotos(seg.photos, pc.slots, local.picks[seg.treeKey] || {})
        .filter((x) => x.photo)
        .map((x) => ({
          slot: x.slot,
          caption: x.caption,
          name: x.photo.name,
          id: x.photo.id,
          thumb: async () => (await getKPhotoData(x.photo.id))?.thumb || null,
          big: async () => (await getKPhotoData(x.photo.id))?.data || null,
        }));
    }
    return { source: 'local', byTree };
  }
  const view = await idbGet(viewKey(group));
  if (!view?.items?.length) return { source: '', byTree: {} };
  const byTree = {};
  for (const it of view.items) {
    const slot = pc.slots.find((s) => s.key === it.slot);
    if (!slot) continue;
    const load = async () => fromBase64(it.b64);
    (byTree[it.treeKey] ||= []).push({ slot, caption: it.caption || '', name: it.name || '', id: `${it.treeKey}|${it.slot}`, thumb: load, big: load });
  }
  for (const k of Object.keys(byTree)) byTree[k].sort((a, b) => pc.slots.indexOf(a.slot) - pc.slots.indexOf(b.slot));
  return { source: 'server', byTree, updated: view.updated };
}

// 写真の束に分ける（1つの束が size を超えないように。1枚で超えるものはその1枚で1束）
//  items：[{ …, b64 }]。返す形：[[item…], …]
export function splitPacks(items, size = PACK_BYTES) {
  const packs = [];
  let cur = [];
  let bytes = 0;
  for (const it of items) {
    const n = (it.b64 || '').length + 200;
    if (cur.length && bytes + n > size) {
      packs.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(it);
    bytes += n;
  }
  if (cur.length) packs.push(cur);
  return packs;
}

// 束の番号を決める：前に置いた番号を使い回し、足りなければ新しい番号（next から）
//  返す形：{ ids: [番号…], next }
export function allocParts(old = [], count, next = 1) {
  const ids = old.slice(0, count);
  let n = Math.max(next, ...old.map((x) => x + 1), 1);
  while (ids.length < count) ids.push(n++);
  return { ids, next: n };
}

// サーバーに置く（写真を取り込んだ端末から）。groups：まとまりの鍵の並び
//  shrink：大きい写真（ArrayBuffer）を小さくする関数（画面では photoFile.js の shrinkJpeg）
//  onProgress(済んだ数, 全部の数)。返す形：{ groups: 置いたまとまりの数, photos: 写真の数 }
//  取り込んだ写真のないまとまりは飛ばす（サーバーにある前の写真はそのまま）
export async function putPhotoView(server, state, cfg, groups, { shrink, fetchFn = fetch, onProgress = () => {}, now = new Date().toISOString() } = {}) {
  const got = await getFile(server, VIEW_INDEX, fetchFn);
  const index = got ? JSON.parse(new TextDecoder().decode(got.buffer)) : { v: 1, groups: {}, next: 1 };
  index.groups ||= {};
  const enc = new TextEncoder();
  let nGroups = 0;
  let nPhotos = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi];
    const { source, byTree } = await photosByTree(state, group, cfg);
    if (source !== 'local') continue;
    const items = [];
    for (const [treeKey, list] of Object.entries(byTree)) {
      for (const x of list) {
        const data = await x.big();
        if (!data) continue;
        items.push({ treeKey, slot: x.slot.key, caption: x.caption, name: x.name, b64: toBase64(await shrink(data, VIEW_PX)) });
        onProgress(gi, groups.length, items.length);
      }
    }
    const packs = splitPacks(items);
    const { ids, next } = allocParts(index.groups[group]?.parts || [], packs.length, index.next || 1);
    for (let i = 0; i < packs.length; i++) {
      const body = JSON.stringify({ v: 1, group, items: packs[i] });
      await putFile(server, packKind(ids[i]), `${packKind(ids[i])}.json`, enc.encode(body).buffer, fetchFn);
    }
    index.groups[group] = { parts: ids, count: items.length, updated: now };
    index.next = next;
    // 1つのまとまりを置くたびに要点も置く（途中で止まっても、置けたまとまりはスマホで受け取れる）
    await putFile(server, VIEW_INDEX, `${VIEW_INDEX}.json`, enc.encode(JSON.stringify(index)).buffer, fetchFn);
    nGroups++;
    nPhotos += items.length;
  }
  return { groups: nGroups, photos: nPhotos };
}

// サーバーから受け取る（スマホなど）。前に受け取ったときから変わったまとまりだけ受け取る
//  返す形：{ groups: 受け取ったまとまりの数, photos: 写真の数, total: サーバーにある写真の数 }
export async function getPhotoView(server, { fetchFn = fetch } = {}) {
  const got = await getFile(server, VIEW_INDEX, fetchFn);
  if (!got) return { groups: 0, photos: 0, total: 0 };
  const index = JSON.parse(new TextDecoder().decode(got.buffer));
  const had = (await idbGet(LOCAL_INDEX)) || { groups: {} };
  const dec = new TextDecoder();
  let nGroups = 0;
  let nPhotos = 0;
  let total = 0;
  for (const [group, g] of Object.entries(index.groups || {})) {
    total += g.count || 0;
    if (had.groups?.[group]?.updated === g.updated) continue;
    const items = [];
    for (const id of g.parts || []) {
      const f = await getFile(server, packKind(id), fetchFn);
      if (!f) throw new Error('サーバーの写真の一部がありません。写真を取り込んだ端末で、もう一度「写真をサーバーに置く」を押してください');
      const pack = JSON.parse(dec.decode(f.buffer));
      if (pack.group !== group) throw new Error('サーバーの写真の束が食い違っています。写真を取り込んだ端末で、もう一度「写真をサーバーに置く」を押してください');
      items.push(...pack.items);
    }
    await idbPut(viewKey(group), { updated: g.updated, items });
    had.groups = { ...had.groups, [group]: { updated: g.updated } };
    await idbPut(LOCAL_INDEX, had);
    nGroups++;
    nPhotos += items.length;
  }
  return { groups: nGroups, photos: nPhotos, total };
}
