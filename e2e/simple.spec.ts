// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('simple view: three lists, my products, details, and back to full', async ({ page }) => {
  await page.goto('/?quarter=2026-Q4');
  await expect(page.locator('.pill').first()).toBeVisible();

  // The switch in the full view's top bar keeps the filters.
  const modes = page.getByRole('navigation', { name: 'Interface' });
  await modes.getByRole('link', { name: 'Simple' }).click();
  await expect(page).toHaveURL(/\/simple\?quarter=2026-Q4$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("What's changing in Microsoft products");
  for (const name of [
    /^New in the last 30 days/,
    /^Coming in the next 3 months/,
    /^Going away in the next 12 months/,
  ])
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  // None of the full view's machinery.
  await expect(page.getByRole('navigation', { name: 'Views' })).toHaveCount(0);
  await expect(page.getByRole('complementary')).toHaveCount(0);

  // My products: add one from the box, as a chip that goes in the address.
  await page.getByRole('searchbox', { name: 'Add a product' }).fill('azure');
  await page
    .getByRole('list', { name: 'Products to add' })
    .getByRole('button', { name: /^Azure \(all\)/ })
    .click();
  await expect(page).toHaveURL(/fam=Azure/);
  await expect(page.getByRole('button', { name: /^Remove Azure/ })).toBeVisible();

  // A feature opens in place, with a way to the full view.
  const first = page.locator('.s-head').first();
  if (await first.count()) {
    await first.click();
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'See it in the full view' }).first()).toBeVisible();
  }

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);

  // Full again, with the product still picked.
  await page.getByRole('navigation', { name: 'Interface' }).getByRole('link', { name: 'Full' }).click();
  await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();
  await expect(page).toHaveURL(/fam=Azure/);

  // Reopening the site always gives the full view, with the products picked in the simple view.
  await page.goto('/simple?fam=Azure');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("What's changing in Microsoft products");
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Views' })).toBeVisible();
  await expect(page).toHaveURL(/^[^?]*\/\?fam=Azure$/);
});

test('simple view: export and print use the three lists', async ({ page }) => {
  await page.goto('/simple');
  await expect(page.getByRole('heading', { level: 2, name: /^Coming in the next 3 months/ })).toBeVisible();
  await page.getByRole('button', { name: /^Export \d+ features$/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /Markdown/ }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const md = Buffer.concat(chunks).toString('utf8');
  expect(md).toContain('# Preview Radar: new, coming and going');
  expect(md).toMatch(/^## Coming in the next 3 months \(\d+\)$/m);

  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('article', { name: 'Print report' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: "What's changing in Microsoft products" }),
  ).toBeHidden();
});
