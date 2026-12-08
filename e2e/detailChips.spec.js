// 「有」のとき入れる項目のボタン：設定 chipsJoin があれば、いくつでも選べる（架空の設定・台帳）
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { makeLedger } from '../test/helpers/makeLedger.js';

test('chipsJoin のある項目は、ボタンを2つ押すと両方入り、もう一度押すと外れる', async ({ page }) => {
  const cfg = JSON.parse(fs.readFileSync('test/fixtures/sample-config.json', 'utf8'));
  cfg.details.find((d) => d.field === 'fungusName').chipsJoin = '・';
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/chips-config.json', JSON.stringify(cfg));
  fs.writeFileSync('test-results/chips-ledger.xlsx', Buffer.from(await makeLedger()));

  await page.goto('./');
  await page.setInputFiles('[data-testid=config-file]', 'test-results/chips-config.json');
  await expect(page.locator('[data-testid=config-status] .ok')).toBeVisible();
  await page.setInputFiles('[data-testid=ledger-file]', 'test-results/chips-ledger.xlsx');
  await expect(page.locator('[data-testid=ledger-status] .ok')).toBeVisible();
  await page.click('.tab:has-text("一覧")');
  await page.click('[data-tree=AB002]');
  await page.click('[data-group=fungus] [data-v="有"]');

  await page.click('.chip:has-text("ツヨイタケ")');
  await page.click('.chip:has-text("コワイタケ")');
  await expect(page.locator('#f-fungusName')).toHaveValue('ツヨイタケ・コワイタケ');
  await expect(page.locator('.chip.on:has-text("ツヨイタケ")')).toBeVisible();
  await expect(page.locator('.chip.on:has-text("コワイタケ")')).toBeVisible();

  await page.click('.chip:has-text("ツヨイタケ")');
  await expect(page.locator('#f-fungusName')).toHaveValue('コワイタケ');
  await expect(page.locator('.chip.on:has-text("ツヨイタケ")')).toHaveCount(0);
});
