// 写真の画面の「サーバー」欄：カルテの枠に選んだ写真を小さくしてサーバーに置く／受け取る（ほかの端末で見る用。src/store/kphotoView.js）
//  置く：写真を取り込んだ端末から（調査者・事務のどちらでも。カルテの写真は見る用なので、台帳などと違い誰でも置ける）
//  受け取る：ほかの端末（スマホなど）で。受け取った写真は入力画面の「カルテの写真」と一覧の「写真が足りない木」に使う。カルテには貼らない
import { useRef, useState } from 'react';
import { groupKeys } from '../core/groups.js';
import { getPhotoView, putPhotoView } from '../store/kphotoView.js';
import { shrinkJpeg } from './photoFile.js';

export default function PhotoServerBox({ state, cfg, group, hasLocal, toast }) {
  const [busy, setBusy] = useState('');
  const running = useRef(false); // 最中に続けて押されても1回だけ
  const sv = state.server || {};
  if (!sv.url || !sv.pass) return null;

  const run = async (label, fn) => {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      toast(e.message || `${label}できませんでした`);
    } finally {
      running.current = false;
      setBusy('');
    }
  };
  const put = (groups) =>
    run('写真をサーバーに置く', async () => {
      const r = await putPhotoView(sv, state, cfg, groups, {
        shrink: shrinkJpeg,
        onProgress: (g, n, k) => setBusy(`写真をサーバーに置いています（${g + 1}/${n} 路線・${k}枚）`),
      });
      toast(r.groups ? `写真をサーバーに置きました（${r.groups}路線・${r.photos}枚）` : 'この端末に取り込んだ写真がありません');
    });
  const get = () =>
    run('サーバーの写真を受け取る', async () => {
      const r = await getPhotoView(sv);
      toast(r.total ? (r.groups ? `写真を受け取りました（${r.groups}路線・${r.photos}枚）` : '新しい写真はありませんでした') : 'サーバーにはまだ写真が置かれていません');
    });

  return (
    <div className="sec" data-testid="kp-server">
      <h2>サーバー（ほかの端末で見る用）</h2>
      {hasLocal ? (
        <>
          <p className="hint">カルテの枠に選んだ写真を小さくして（長い辺 480px）サーバーに置きます。ほかの端末（スマホ）で「受け取る」と、入力画面で写真と足りない写真を見られます。カルテの出力は、この端末で行ってください。</p>
          <div className="acts">
            <button type="button" className="btn" onClick={() => put([group])} disabled={!!busy} data-testid="kp-put-group">
              この路線の写真をサーバーに置く
            </button>
            <button type="button" className="btn" onClick={() => put(groupKeys(state.trees, cfg))} disabled={!!busy} data-testid="kp-put-all">
              すべての路線の写真をサーバーに置く
            </button>
          </div>
        </>
      ) : (
        <p className="hint">この端末に取り込んだ写真はありません。ほかの端末でサーバーに置いた写真を受け取ると、入力画面で見られます（カルテには貼りません）。</p>
      )}
      <button type="button" className="btn" onClick={get} disabled={!!busy} data-testid="kp-get">
        サーバーの写真を受け取る
      </button>
      {busy && <p className="hint" data-testid="kp-server-busy">{busy}…</p>}
    </div>
  );
}
