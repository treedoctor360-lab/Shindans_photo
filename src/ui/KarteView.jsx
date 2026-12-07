// 詳しい診断の記録を、確認用カルテの形で画面に出す（見るだけ。ダウンロードしなくても確かめられる）
//  ダウンロードと同じ仕組み（exportKarte）でその1本のカルテを作り、画面の表にする（src/excel/sheetView.js）。
//  入力中の記録でも、今の入力内容で作る。図形・画像は出ない
//  embed：画面の中の枠に出す（写真の画面の横の欄。閉じるボタンは出さない）
//  tree を渡すと簡易診断のカルテ（設定 karte。提出用の様式）で作る（rec・form は使わない）
//  trees（木の並び）を渡すと、その木すべての簡易診断のカルテを作り、上から順に並べてスクロールで見る（一覧の「カルテでまとめて見る」）
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { exportKarte } from '../excel/karteExport.js';
import { bookView } from '../excel/sheetView.js';
import { karteRecords } from '../store/initial.js';
import { simpleKarteRecord } from '../core/simpleKarte.js';
import { loadKarteTemplateFile } from '../store/state.js';

// シート1枚を表にする
function Sheet({ view }) {
  return (
    <table className="kv-t" style={{ width: view.width }} data-testid="kv-table">
      <colgroup>
        {view.cols.map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <tbody>
        {view.rows.map((r) => (
          <tr key={r.key} style={{ height: r.height }}>
            {r.cells.map((c) => (
              <td
                key={c.key}
                rowSpan={c.rowSpan > 1 ? c.rowSpan : undefined}
                colSpan={c.colSpan > 1 ? c.colSpan : undefined}
                style={c.spill ? { ...c.style, overflow: 'visible' } : c.style}
                data-cell={c.key}
              >
                {/* 右の空いたセルまではみ出して見せる（Excel と同じ） */}
                {c.spill ? <div className="kv-spill" style={{ width: c.spill - 4 }}>{c.text}</div> : c.text}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// 表を scale 倍の大きさで見せる
//  CSS の zoom は iPhone（Safari）で、小さくしたときに文字だけが大きく直され（文字の自動拡大）、
//  罫線が消えることがあるので使わない。表は元の大きさのまま置き、見た目だけを transform で縮める。
//  transform は場所を取る大きさを変えないので、外の枠に縮めた後の幅・高さを入れる
function Page({ view, scale }) {
  const inner = useRef(null);
  const [h, setH] = useState(0); // 表の元の高さ（px）
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return undefined;
    const measure = () => setH(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  return (
    <div className="kv-page" style={{ width: view.width * scale, height: h ? h * scale : undefined }} data-testid="kv-page">
      <div className="kv-scale" ref={inner} style={{ width: view.width, transform: `scale(${scale})` }}>
        <Sheet view={view} />
      </div>
    </div>
  );
}

export default function KarteView({ state, cfg, rec, form, tree = null, trees = null, embed = false, onClose }) {
  const [views, setViews] = useState(null); // [{ name, form, width, cols, rows }]
  const [error, setError] = useState('');
  const [notes, setNotes] = useState([]); // 収まらなかった欄など
  const [at, setAt] = useState(0); // 出しているシート
  const [zoom, setZoom] = useState(null); // null：画面の幅に合わせる
  const [fit, setFit] = useState(1);
  const box = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const file = await loadKarteTemplateFile();
        if (!file) throw new Error('この端末にカルテの様式がありません。設定の「カルテの様式」で読み込むか、「サーバーから受け取る」で受け取ってください');
        const r = trees
          ? await exportKarte(file.buffer.slice(0), trees.map((t) => simpleKarteRecord(t, cfg)), cfg, cfg.karte, { submit: true })
          : tree
          ? await exportKarte(file.buffer.slice(0), [simpleKarteRecord(tree, cfg)], cfg, cfg.karte, { submit: true })
          : await exportKarte(file.buffer.slice(0), karteRecords(state, [rec], cfg), cfg);
        if (r.errors.length) throw new Error(`カルテを作れませんでした：${r.errors[0]}`);
        if (!r.buffer) throw new Error('この木の種類のカルテの様式がありません');
        // カルテのシートだけを出す（様式からそのまま写したシート（選択肢の一覧など）は後ろにあるので出さない）
        const vs = (await bookView(r.buffer)).slice(0, r.stats.sheets.length);
        const forms = r.stats.sheets.map((s) => s.form);
        if (!alive) return;
        setViews(vs.map((v, i) => ({ ...v, form: forms[i] })));
        setAt(Math.max(0, forms.indexOf(form)));
        setNotes(r.stats.tooLong.map((x) => `${trees ? `${x.sheet} の ` : ''}${x.cell} の文が枠に収まりません`));
      } catch (e) {
        if (alive) setError(e.message || 'カルテを作れませんでした');
      }
    })();
    return () => {
      alive = false;
    };
    // 開いたときの入力内容で1回だけ作る（入力を直したら、閉じて開き直す）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = views?.[at];
  // 画面の幅に合わせる大きさ
  useEffect(() => {
    if (!view || !box.current) return undefined;
    const calc = () => setFit(Math.min(1.5, Math.max(0.3, (box.current.clientWidth - 16) / view.width)));
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, [view]);
  const scale = zoom ?? fit;
  const step = (d) => setZoom(Math.min(3, Math.max(0.3, Math.round((scale + d) * 10) / 10)));

  return (
    <div className={embed ? 'kv kv-embed' : 'kv'} role={embed ? undefined : 'dialog'} aria-label="カルテで見る" data-testid="karte-view">
      <div className="kv-bar">
        <b>{trees ? `カルテ（見るだけ・${trees.length}本）` : tree ? 'カルテ（見るだけ）' : 'カルテ（確認用）'}</b>
        {!trees && views && views.length > 1 && (
          <span className="kv-tabs">
            {views.map((v, i) => (
              <button key={v.name} type="button" className={`btn${i === at ? ' fill' : ''}`} onClick={() => setAt(i)} data-kv-sheet={v.name}>
                {v.name}
              </button>
            ))}
          </span>
        )}
        <span className="kv-zoom">
          <button type="button" className="btn" onClick={() => step(-0.1)} aria-label="小さく">
            －
          </button>
          <button type="button" className="btn" onClick={() => setZoom(null)} data-testid="kv-fit">
            {Math.round(scale * 100)}%
          </button>
          <button type="button" className="btn" onClick={() => step(0.1)} aria-label="大きく">
            ＋
          </button>
        </span>
        {!embed && (
          <button type="button" className="btn" onClick={onClose} data-testid="kv-close">
            閉じる
          </button>
        )}
      </div>
      <div className="kv-body" ref={box}>
        {error && <div className="alert warn" data-testid="kv-error">{error}</div>}
        {!error && !views && <div className="hint">カルテを作っています…</div>}
        {notes.length > 0 && (
          <div className="alert warn">
            {notes.join('・')}
          </div>
        )}
        {trees
          ? (views || []).map((v, i) => (
              <div key={v.name} className="kv-item" data-testid="kv-item">
                <div className="kv-head">
                  {v.name}
                  {trees[i]?.species ? `　${trees[i].species}` : ''}
                </div>
                <Page view={v} scale={scale} />
              </div>
            ))
          : view && (
              <Page view={view} scale={scale} />
            )}
        <p className="hint">
          {embed ? '見るだけです。図形・画像は出ません。' : '見るだけの画面です。直すときは閉じて入力画面で直し、もう一度開いてください。図形・画像は出ません。'}
        </p>
      </div>
    </div>
  );
}
