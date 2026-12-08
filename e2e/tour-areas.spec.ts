// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const Q = 'quarter=2026-Q4';

test('the tour: opens from the help button, steps through, and closes with Escape', async ({ page }) => {
  await page.goto(`/?${Q}`);
  await expect(page.locator('.pill').first()).toBeVisible();
  // Automated browsers don't get the first-visit tour by themselves.
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const help = page.getByRole('button', { name: 'Take the tour' });
  await help.click();
  const tour = page.getByRole('dialog', { name: 'Welcome to Preview Radar' });
  await expect(tour).toBeFocused();
  await expect(tour).toContainText('Step 1 of 6');
  expect((await new AxeBuilder({ page }).include('.tour').analyze()).violations).toEqual([]);

  await tour.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByRole('dialog', { name: 'Six ways to look' })).toBeVisible();
  await expect(page.locator('.tour-spot')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Narrow it down' })).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('dialog', { name: 'Six ways to look' })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(help).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('radar.tour.done'))).toBe('1');

  // The last step closes with Done.
  await help.click();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Keep, share and export' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('find a product or area across families, and filter by an area', async ({ page }) => {
  await page.goto('/timeline');
  await expect(page.locator('.namebtn').first()).toBeVisible();
  const rail = page.getByRole('complementary', { name: 'Filters' });

  // Areas sit under their product.
  await rail.getByRole('button', { name: 'Show Microsoft 365 products' }).click();
  await rail.getByRole('button', { name: 'Show Microsoft Teams areas' }).click();
  await expect(
    rail.getByRole('list', { name: 'Microsoft Teams areas' }).getByRole('button').first(),
  ).toBeVisible();

  // One search over every family finds an area by its product and its name.
  const find = rail.getByRole('searchbox', { name: 'Find a product or area' });
  await find.fill('teams calling');
  const hits = rail.getByRole('list', { name: 'Matching products and areas' });
  await hits.getByRole('button', { name: /^Teams · Calling & phone, \d+\. Activate to include$/ }).click();
  await expect(page).toHaveURL(/fam=Microsoft\+365::Microsoft\+Teams::calling/);
  await expect(
    page.getByRole('button', { name: 'Remove filter Family Teams · Calling & phone' }),
  ).toBeVisible();
  await expect(page.locator('.namebtn')).not.toHaveCount(0);

  await find.fill('no such product at all');
  await expect(hits).toContainText('No product or area matches.');
});

test('on a wide screen the page itself never scrolls: each area scrolls on its own', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const url of [`/?${Q}`, '/compare?qa=2026-Q3&qb=2026-Q4', '/timeline', '/topics', '/watchlist']) {
    await page.goto(url);
    await expect(page.locator('#main')).toBeVisible();
    await page.waitForTimeout(500);
    const fits = await page.evaluate(
      () =>
        document.documentElement.scrollHeight <= window.innerHeight &&
        document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(fits, url).toBe(true);
  }
});
