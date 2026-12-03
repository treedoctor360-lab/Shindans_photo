// 一覧の「写真が足りない木」：今のまとまりの木ごとに、カルテの写真が足りているか（目安。src/core/photoNeed.js）
//  写真は、この端末に取り込んだ写真か、サーバーから受け取った写真（src/store/kphotoView.js）。どちらもなければ調べない
//  返す形：{ any: 写真があるか, ids: 足りない木の id の集まり }
import { useEffect, useState } from 'react';
import { groupKeys, treesOfGroup } from '../core/groups.js';
import { photoNeed } from '../core/photoNeed.js';
import { photosByTree } from '../store/kphotoView.js';
import { simpleKey } from '../store/surveys.js';

const EMPTY = { group: '', any: false, ids: new Set() };

export function usePhotoMissing(state, cfg) {
  const [res, setRes] = useState(EMPTY);
  const pc = cfg?.karte?.photos;
  const keys = cfg && state.trees.length ? groupKeys(state.trees, cfg) : [];
  const group = keys.includes(state.group) ? state.group : keys[0] || '';
  useEffect(() => {
    let alive = true;
    if (!pc || !group) return undefined;
    (async () => {
      const { source, byTree } = await photosByTree(state, group, cfg);
      const ids = new Set();
      if (source) {
        for (const t of treesOfGroup(state.trees, group, cfg)) {
          if (t.deleted) continue;
          const list = byTree[simpleKey(t, cfg)] || [];
          if (photoNeed(t, cfg, list.map((x) => ({ slot: x.slot, caption: x.caption, photo: true }))).missing.length) ids.add(t.id);
        }
      }
      if (alive) setRes({ group, any: !!source, ids });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, state.trees, cfg, pc]);
  return res.group === group ? res : { ...EMPTY, group };
}
