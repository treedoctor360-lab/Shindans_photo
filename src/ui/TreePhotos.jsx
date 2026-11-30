// 入力画面に出す「カルテの写真」（設定 karte.photos があるとき。見るだけ）
//  「写真」のタブでこの木に当てた写真のうち、カルテに貼る枠（全景・写真1〜3など）に入っているものを、枠の名前・見出しと一緒に並べる。
//  記入済みのカルテから読み込んだ写真もここに出る。選び直すのは「写真」のタブで行う。
//  写真は端末の中だけ（src/store/kphotos.js）。この木に写真がなければ何も出さない。
import { useEffect, useRef, useState } from 'react';
import { groupKey, treesOfGroup } from '../core/groups.js';
import { segmentsOf, slotPhotos } from '../core/kartePhotoPlan.js';
import { toHalf } from '../core/text.js';
import { getKPhotoData, loadKPhotos } from '../store/kphotos.js';
import { simpleKey } from '../store/surveys.js';

export default function TreePhotos({ state, cfg, tree }) {
  const pc = cfg?.karte?.photos;
  const group = pc && tree ? groupKey(tree, cfg) : '';
  const key = pc && tree ? simpleKey(tree, cfg) : '';
  const [shown, setShown] = useState([]); // [{ slot, photo, caption, url }]
  const [big, setBig] = useState(null); // 大きく見ている写真 { url, label }
  const urls = useRef([]); // 今出している絵の URL（入れ替えたときに手放す）
  const show = (out) => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = out.map((x) => x.url);
    setShown(out);
  };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // この木の写真を探して、一覧用の絵を読む（木・まとまりの木が変わったら読み直す）
  const trees = state.trees;
  useEffect(() => {
    let alive = true;
    if (!group) return undefined;
    (async () => {
      const store = await loadKPhotos(group);
      const list = treesOfGroup(trees, group, cfg)
        .filter((t) => !t.deleted)
        .map((t) => ({ key: simpleKey(t, cfg), treeNo: toHalf(t.treeNo).trim() }));
      const seg = segmentsOf(store.photos, list).segments.find((s) => s.treeKey === key);
      const out = [];
      for (const x of seg ? slotPhotos(seg.photos, pc.slots, store.picks[key] || {}) : []) {
        if (!x.photo) continue;
        const d = await getKPhotoData(x.photo.id);
        if (!d?.thumb) continue;
        out.push({ ...x, url: URL.createObjectURL(new Blob([d.thumb], { type: 'image/jpeg' })) });
      }
      if (alive) show(out);
      else out.forEach((x) => URL.revokeObjectURL(x.url));
    })();
    return () => {
      alive = false;
    };
  }, [group, key, trees, cfg, pc]);

  // 押したら大きく見る（カルテに貼る大きさの写真を読む）
  const open = async (x) => {
    const d = await getKPhotoData(x.photo.id);
    if (!d?.data) return;
    setBig({ url: URL.createObjectURL(new Blob([d.data], { type: 'image/jpeg' })), label: x.caption || x.slot.label });
  };
  const close = () => {
    if (big) URL.revokeObjectURL(big.url);
    setBig(null);
  };

  if (!shown.length) return null;
  return (
    <div className="sec tree-photos" data-testid="tree-photos">
      <h2>カルテの写真</h2>
      <div className="hint">見るだけです。選び直すときは「写真」のタブで行います。</div>
      <div className="tree-photos-row">
        {shown.map((x) => (
          <div key={x.slot.key} className="kp-item" data-testid={`tree-photo-${x.slot.key}`}>
            <button type="button" className="kp-img" onClick={() => open(x)} title={x.photo.name}>
              <img src={x.url} alt={x.slot.label} />
              <span className="kp-badge">{x.slot.label}</span>
            </button>
            <div className="kp-cap">
              <span>{x.caption}</span>
            </div>
          </div>
        ))}
      </div>
      {big && (
        <div className="photo-big" role="dialog" aria-label={big.label} onClick={close} data-testid="tree-photo-big">
          <img src={big.url} alt={big.label} />
          <div className="photo-big-cap">{big.label}（押すと閉じます）</div>
        </div>
      )}
    </div>
  );
}
