// 入力画面に出す「カルテの写真」（設定 karte.photos があるとき。見るだけ）
//  「写真」のタブでこの木に当てた写真のうち、カルテに貼る枠（全景・写真1〜3など）に入っているものを、枠の名前・見出しと一緒に並べる。
//  記入済みのカルテから読み込んだ写真もここに出る。選び直すのは「写真」のタブで行う。
//  この端末に取り込んだ写真がなければ、サーバーから受け取った写真（小さい写真。src/store/kphotoView.js）を出す。
//  撮る写真に足りないものがあれば知らせる（src/core/photoNeed.js。目安）。
//  そのまとまりに写真が1枚もなければ何も出さない。この木に写真がなく、要る写真もなければ出さない。
import { useEffect, useRef, useState } from 'react';
import { groupKey } from '../core/groups.js';
import { photoNeed } from '../core/photoNeed.js';
import { photosByTree } from '../store/kphotoView.js';
import { simpleKey } from '../store/surveys.js';

export default function TreePhotos({ state, cfg, tree }) {
  const pc = cfg?.karte?.photos;
  const group = pc && tree ? groupKey(tree, cfg) : '';
  const key = pc && tree ? simpleKey(tree, cfg) : '';
  const [shown, setShown] = useState({ list: [], source: '', any: false }); // list：[{ slot, caption, name, url, big }]
  const [big, setBig] = useState(null); // 大きく見ている写真 { url, label }
  const urls = useRef([]); // 今出している絵の URL（入れ替えたときに手放す）
  const show = (next) => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = next.list.map((x) => x.url);
    setShown(next);
  };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // この木の写真を探して、一覧用の絵を読む（木・まとまりの木が変わったら読み直す）
  const trees = state.trees;
  useEffect(() => {
    let alive = true;
    if (!group) return undefined;
    (async () => {
      const { source, byTree } = await photosByTree(state, group, cfg);
      const list = [];
      for (const x of byTree[key] || []) {
        const d = await x.thumb();
        if (!d) continue;
        list.push({ slot: x.slot, caption: x.caption, name: x.name, big: x.big, url: URL.createObjectURL(new Blob([d], { type: 'image/jpeg' })) });
      }
      const next = { list, source, any: Object.keys(byTree).length > 0 };
      if (alive) show(next);
      else list.forEach((x) => URL.revokeObjectURL(x.url));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, key, trees, cfg, pc]);

  // 押したら大きく見る（取り込んだ端末ならカルテに貼る大きさ、受け取った写真ならその大きさ）
  const open = async (x) => {
    const d = await x.big();
    if (!d) return;
    setBig({ url: URL.createObjectURL(new Blob([d], { type: 'image/jpeg' })), label: x.caption || x.slot.label });
  };
  const close = () => {
    if (big) URL.revokeObjectURL(big.url);
    setBig(null);
  };

  if (!shown.any) return null;
  const missing = photoNeed(tree, cfg, shown.list.map((x) => ({ slot: x.slot, caption: x.caption, photo: true }))).missing;
  if (!shown.list.length && !missing.length) return null; // この木に写真がなく、要る写真もない
  return (
    <div className="sec tree-photos" data-testid="tree-photos">
      <h2>カルテの写真</h2>
      <div className="hint">
        見るだけです。選び直すときは「写真」のタブで行います。
        {shown.source === 'server' && '（サーバーから受け取った小さい写真です）'}
      </div>
      {missing.length > 0 && (
        <div className="alert warn" data-testid="tree-photo-missing">
          写真が足りません（目安）：{missing.join('・')}
        </div>
      )}
      {shown.list.length > 0 && (
        <div className="tree-photos-row">
          {shown.list.map((x) => (
            <div key={x.slot.key} className="kp-item" data-testid={`tree-photo-${x.slot.key}`}>
              <button type="button" className="kp-img" onClick={() => open(x)} title={x.name}>
                <img src={x.url} alt={x.slot.label} />
                <span className="kp-badge">{x.slot.label}</span>
              </button>
              <div className="kp-cap">
                <span>{x.caption}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {big && (
        <div className="photo-big" role="dialog" aria-label={big.label} onClick={close} data-testid="tree-photo-big">
          <img src={big.url} alt={big.label} />
          <div className="photo-big-cap">{big.label}（押すと閉じます）</div>
        </div>
      )}
    </div>
  );
}
