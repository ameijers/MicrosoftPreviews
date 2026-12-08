// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { expect, test } from '@playwright/test';

const Q = 'quarter=2026-Q4';

test('export: a menu with CSV, Markdown and a print report', async ({ page }) => {
  await page.goto(`/?${Q}&st=ga`);
  await expect(page.locator('.pill').first()).toBeVisible();
  const button = page.getByRole('button', { name: /^Export \d+ features$/ });

  // The keyboard opens the menu on its first item; Escape closes it and returns to the button.
  await button.focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.getByRole('menu', { name: 'Export as' });
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: /Markdown/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();

  // Markdown: a heading with the quarter, the filters, and the features per family.
  await button.click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /Markdown/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^preview-radar-\d{4}-\d{2}-\d{2}\.md$/);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const md = Buffer.concat(chunks).toString('utf8');
  expect(md).toContain('# Preview Radar: Quarter view, Q4 2026');
  expect(md).toContain('- **Filters:** Status: Generally available');
  expect(md).toMatch(/^## .+ \(\d+\)$/m);
  expect(md).toContain('Generally available · GA ');

  // Print: the report replaces the page while printing, and goes away afterwards.
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  const report = page.getByRole('article', { name: 'Print report' });
  await expect(report.getByRole('heading', { level: 1 })).toHaveText('Preview Radar: Quarter view, Q4 2026');
  await expect(page.getByRole('banner')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(report).toHaveCount(0);
});

test('light mode: switches, is remembered, and the button says which is on', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`/?${Q}`);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const toggle = page.getByRole('button', { name: 'Light mode' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('light mode follows the device until you choose', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`/?${Q}`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
