// カルテの写真：PC で取り込んだ写真を小さくしてサーバーに置き、スマホで受け取って入力画面で見る。足りない写真の木を一覧で絞り込む
// サーバーは「にせの Google」（test/helpers/fakeGas.js）。カルテ・木・写真は架空のもの
import { expect, test } from '@playwright/test';
import { makeFakeGas } from '../test/helpers/fakeGas.js';
import { karteFile } from './karteFiles.js';

const URL_ = 'https://example.invalid/macros/s/xxx/exec';
async function connect(page, gas) {
  await page.route(`${URL_}*`, async (route) => {
    const res = await gas.fetchFn(URL_, { body: route.request().postData() });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(await res.json()) });
  });
}
async function setServer(page) {
  await page.click('.tab:has-text("設定")');
  await page.fill('#s-url', URL_);
  await page.fill('#s-pass', 'ひみつ');
}

test.setTimeout(90_000);

test('PC で取り込んだカルテの写真をサーバーに置き、スマホで受け取って見る。足りない写真の木を絞り込める', async ({ browser }) => {
  await karteFile('-pv', { vigor: true });
  const gas = makeFakeGas();
  const cfgPath = 'test-results/karte-import-config-pv.json';

  // PC：記入済みカルテを読み込む（1番は写真なし・2番は全景と写真1）
  const pc = await (await browser.newContext()).newPage();
  await connect(pc, gas);
  await pc.goto('./');
  await pc.setInputFiles('[data-testid=config-file]', cfgPath);
  await expect(pc.locator('[data-testid=config-status] .ok')).toBeVisible();
  await pc.setInputFiles('[data-testid=karte-import-file]', 'test-results/karte-filled-pv.xlsx');
  await pc.click('[data-testid=karte-import-run]');
  await expect(pc.locator('[data-testid=karte-import-result]')).toContainText('読み込んだ木：2本・写真 2枚');
  // 木の記録を送るため、サーバーにつなぐ（保存のたびに送る）
  await setServer(pc);
  await pc.click('.tab:has-text("写真")');
  await pc.click('[data-testid=kp-put-all]');
  await expect(pc.locator('.toast')).toContainText('写真をサーバーに置きました（1路線・2枚）');
  // 木の記録を送る（読み込んだ木は入力済み）
  await pc.click('.tab:has-text("出力")');
  await pc.click('[data-testid=sync]');
  await expect(pc.locator('[data-testid=sync]')).toContainText('サーバーから最新を受け取る');

  // スマホ：同じ設定と木（サーバーから受け取る）
  const phone = await (await browser.newContext()).newPage();
  await connect(phone, gas);
  await phone.goto('./');
  await phone.setInputFiles('[data-testid=config-file]', cfgPath);
  await expect(phone.locator('[data-testid=config-status] .ok')).toBeVisible();
  await setServer(phone);
  await phone.click('[data-testid=server-get]');
  await expect(phone.locator('.toast')).toContainText('カルテの写真（1路線・2枚）');
  // 開き直すと木の記録を受け取る（起動時に自動で送受信する）
  await phone.waitForTimeout(1500); // サーバーの URL が端末に保存されるのを待つ
  await phone.reload();
  await phone.click('.tab:has-text("一覧")');
  await expect(phone.locator('[data-testid=tree-cards] .card')).toHaveCount(2);

  // 一覧：写真が足りない木（1番は写真なし）
  await expect(phone.locator('[data-filter=photo]')).toContainText('写真が足りない木（1）');
  await phone.click('[data-filter=photo]');
  await expect(phone.locator('[data-testid=tree-cards] .card')).toHaveCount(1);
  await expect(phone.locator('[data-testid=tree-cards] .card')).toHaveAttribute('data-tree', '1');
  await expect(phone.locator('[data-testid=card-photo-short]')).toHaveCount(1);
  await phone.locator('[data-testid=tree-cards] .card').first().click();
  await expect(phone.locator('[data-testid=tree-photo-missing]')).toContainText('全景');

  // 2番：受け取った小さい写真が出る
  await phone.click('.tab:has-text("一覧")');
  await phone.click('[data-filter=all]');
  await phone.locator('[data-testid=tree-cards] .card').nth(1).click();
  await expect(phone.locator('[data-testid=tree-photos]')).toContainText('サーバーから受け取った小さい写真です');
  await expect(phone.locator('[data-testid=tree-photo-full] img')).toBeVisible();
  await expect(phone.locator('[data-testid=tree-photo-p1]')).toContainText('試験の見出し');
  await phone.locator('[data-testid=tree-photo-full] button').click();
  await expect(phone.locator('[data-testid=tree-photo-big] img')).toBeVisible();
});
