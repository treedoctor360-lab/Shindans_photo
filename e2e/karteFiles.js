// 記入済みカルテ（架空）を作る：アプリで書き出したカルテに、塗りつぶしただけの絵を貼る（2番に全景と写真1）
//  test-results/karte-import-config{tag}.json（設定）と test-results/karte-filled{tag}.xlsx（カルテ）を書く
//  tag：テストのファイルごとに名前を分ける（並んで動くテストが同じファイルを書き合わないように）
//  vigor：樹勢もカルテに書いて読ませ、どの木にも全景を求める（足りない写真を調べるテスト用）
import fs from 'node:fs';
import { files, png } from './officeFiles.js';
import { blankTree } from '../src/core/tree.js';
import { photoCaptionKey, simpleKarteRecord } from '../src/core/simpleKarte.js';
import { exportKarte } from '../src/excel/karteExport.js';
import { addKartePhotos } from '../src/excel/kartePhotos.js';
import { makeSimpleKarteTemplate } from '../test/helpers/makeSimpleKarte.js';

export async function karteFile(tag = '', { vigor = false } = {}) {
  await files();
  const cfg = JSON.parse(fs.readFileSync('test-results/office-config.json', 'utf8'));
  // 路線番号の欄と、路線の一覧（架空）を足す
  cfg.karte.sheets[0].cells.push({ cell: 'D3', key: 'routeNo' });
  cfg.addGroups.fields.push({ key: 'routeNo', label: '路線番号' });
  cfg.addGroups.presets = [{ label: '試験の並木通り(テ9)', values: { routeName: '試験の並木通り(テ9)', routeNo: 'テ9' }, tree: { species: 'テストノキ' } }];
  if (vigor) {
    cfg.karte.sheets[0].cells.push({ cell: 'D4', key: 'vigor' });
    cfg.photo.fullOnly = [{ field: 'vigor', eq: cfg.options.vigor[0] }];
  }
  fs.writeFileSync(`test-results/karte-import-config${tag}.json`, JSON.stringify(cfg));
  const base = { siteType: 'street', routeName: '試験の並木通り(テ9)', routeNo: 'テ9', species: 'テストノキ', done: true, date: '2099-11-10', measuresV: 2, measures: [], ...(vigor ? { vigor: cfg.options.vigor[0] } : {}) };
  const v = JSON.parse(fs.readFileSync('test/fixtures/sample-config.json', 'utf8'));
  const trees = [
    blankTree({ ...base, id: 'a', treeNo: '1', girths: ['0.9'], lean: '無', decay: '無', notes: '枝の偏りが見られる。', initialNeeded: v.initial.no }),
    blankTree({ ...base, id: 'b', treeNo: '2', girths: ['1.1'], lean: '有', decay: '有', initialNeeded: v.initial.yes }),
  ];
  const recs = trees.map((t) => simpleKarteRecord(t, cfg));
  recs[1][photoCaptionKey(1)] = '試験の見出し';
  const r = await exportKarte(await makeSimpleKarteTemplate(), recs, cfg, cfg.karte, { submit: true });
  const p = await addKartePhotos(r.buffer, [{ sheet: '2', pics: [{ slot: 'full', data: png(30, 40, [20, 140, 60]), w: 30, h: 40 }, { slot: 'p1', data: png(40, 30, [150, 90, 30]), w: 40, h: 30 }] }], cfg.karte.photos);
  fs.writeFileSync(`test-results/karte-filled${tag}.xlsx`, Buffer.from(p.buffer));
}
