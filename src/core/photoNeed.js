// カルテに貼る写真が足りているか（目安）。設定 karte.photos があるとき
//  撮る写真（photoPlan の shoot：全景と、入力内容から決まる弱点などの写真）と、
//  写真のタブでその木に当てた写真（枠に入った写真と見出し）を比べる。
//  ・全景の枠があり、全景の写真がなければ「全景」が足りない
//  ・全景のほかの枠（例 写真1〜3）は、撮る写真の数（枠の数まで）より少なければ足りない。
//    足りない写真の名前は、見出しに名前が入っていない撮る写真から出す（見出しで当てられなければ「写真 あと○枚」）
//  伐採済み・削除した木・樹勢がまだの木は、写真を求めない
import { photoPlan } from './photo.js';
import { isFelled } from './tree.js';

// 見出しと写真の名前を比べるときの形（「枯れ枝」と「枯枝」、空白・中黒の違いを見ない）
const norm = (s) => String(s || '').replace(/[れ・\s]/g, '');
const sameName = (caption, name) => {
  const c = norm(caption);
  const n = norm(name);
  return !!c && !!n && (c.includes(n) || n.includes(c));
};

//  filled：その木の枠ごとの写真 [{ slot, photo（なければ null）, caption }]（kartePhotoPlan.js の slotPhotos の形）
//  返す形：{ need: [撮る写真の名前…], missing: [足りない写真の名前…] }
export function photoNeed(tree, cfg, filled = []) {
  const pc = cfg?.karte?.photos;
  if (!pc || !tree || tree.deleted || isFelled(tree, cfg) || !tree.vigor) return { need: [], missing: [] };
  const plan = photoPlan(tree, cfg);
  const fullName = cfg.photo?.fullName || '全景';
  const fullNeeded = plan.shoot.some((s) => s.key === 'full');
  const weak = [...new Set(plan.shoot.filter((s) => s.key !== 'full').map((s) => s.name).filter(Boolean))];
  const missing = [];
  if (fullNeeded && pc.slots.some((s) => s.full) && !filled.some((x) => x.slot?.full && x.photo)) missing.push(fullName);
  const room = pc.slots.filter((s) => !s.full).length;
  const others = filled.filter((x) => !x.slot?.full && x.photo);
  const short = Math.min(weak.length, room) - others.length;
  if (short > 0) {
    const unmatched = weak.filter((n) => !others.some((x) => sameName(x.caption, n)));
    if (unmatched.length) missing.push(...unmatched.slice(0, short));
    else missing.push(`写真 あと${short}枚`);
  }
  return { need: [...(fullNeeded ? [fullName] : []), ...weak], missing };
}
