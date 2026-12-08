// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// The seed data (docs/source-samples) is densest in late 2026, so the tests pin that quarter.
const Q = 'quarter=2026-Q4';

test('quarter board: filters, detail panel, URL state and CSV', async ({ page }) => {
  await page.goto(`/?${Q}`);
  await expect(page.getByRole('heading', { name: 'Q4 2026', level: 1 })).toBeVisible();
  const board = page.getByRole('region', { name: 'Quarter board, Q4 2026' });
  await expect(board.locator('.pill').first()).toBeVisible();
  await expect(page.locator('.filterbar-none')).toContainText('No filters applied');

  // Three-state facet: include, then exclude, then clear; each step is a chip and a URL parameter.
  const rail = page.getByRole('complementary', { name: 'Filters' });
  const ga = rail.getByRole('button', { name: /^Generally available, \d+\. Activate to include$/ });
  await ga.click();
  await expect(page).toHaveURL(/st=ga/);
  const chips = page.getByRole('list', { name: 'Active filters' });
  await expect(chips).toContainText('Generally available');
  await rail.getByRole('button', { name: /^Generally available, included/ }).click();
  await expect(page).toHaveURL(/st=-ga/);
  await expect(chips).toContainText('not Generally available');
  await chips.getByRole('button', { name: 'Remove filter Status not Generally available' }).click();
  await expect(page).not.toHaveURL(/st=/);

  // Lanes by status.
  await page.getByRole('group', { name: 'Group lanes by' }).getByRole('button', { name: 'Status' }).click();
  await expect(page).toHaveURL(/lanes=status/);

  // Selecting a pill fills the detail panel and puts the feature in the URL.
  const pill = board.locator('.pill').first();
  const title = (await pill.getAttribute('data-tip'))!;
  await pill.click();
  await expect(page).toHaveURL(/item=[0-9a-f]{16}/);
  const detail = page.getByRole('complementary', { name: title });
  await expect(detail.getByRole('heading', { level: 2 })).toHaveText(title);
  await expect(detail.getByRole('list', { name: 'Lifecycle' })).toBeVisible();
  await expect(detail.getByRole('heading', { name: 'Related content' })).toBeVisible();

  // The next quarter is one click away and kept in the URL.
  await page.getByRole('button', { name: 'Next quarter' }).click();
  await expect(page.getByRole('heading', { name: 'Q1 2027', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/quarter=2027-Q1/);

  // CSV export, from the Export menu, downloads a dated file.
  await page.getByRole('button', { name: /^Export \d+ features$/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /CSV for Excel/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^preview-radar-\d{4}-\d{2}-\d{2}\.csv$/);
});

test('the side panels resize by drag or keyboard, and keep their width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?${Q}`);
  const rail = page.getByRole('complementary', { name: 'Filters' });
  const handle = page.getByRole('separator', { name: 'Resize the filters panel' });
  const before = (await rail.boundingBox())!.width;

  // Drag the inner edge 100 px to the right.
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + 200);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + 100, h.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await rail.boundingBox())!.width - before)).toBe(100);

  // Keyboard: arrows move it, Home resets.
  await handle.focus();
  await page.keyboard.press('Home');
  await expect(handle).toHaveAttribute('aria-valuenow', '272');
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', '288');

  // The details panel resizes the other way, and both are remembered.
  const detail = page.getByRole('separator', { name: 'Resize the details panel' });
  await detail.focus();
  await page.keyboard.press('ArrowLeft');
  await page.reload();
  await expect(handle).toHaveAttribute('aria-valuenow', '288');
  await expect(detail).toHaveAttribute('aria-valuenow', '356');
});

test('the side panels fold to the edges, and are drawers on narrow screens', async ({ page }) => {
  // Wide: beside the view; folded, the view gets the room; remembered.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?${Q}`);
  const main = page.locator('#main');
  const before = (await main.boundingBox())!.width;
  await page.getByRole('button', { name: 'Hide filters' }).click();
  await page.getByRole('button', { name: 'Hide details' }).click();
  await expect.poll(async () => (await main.boundingBox())!.width).toBeGreaterThan(before + 500);
  await page.reload();
  const showFilters = page.getByRole('button', { name: /^Filters/ });
  await expect(showFilters).toHaveAttribute('aria-expanded', 'false');
  await showFilters.click();
  await page.getByRole('button', { name: /^Details/ }).click();
  await expect(page.getByRole('button', { name: 'Hide filters' })).toBeVisible();

  // Narrow: nothing below the view; the panels open over it and close with Escape.
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(`/?${Q}`);
  const box = (await main.boundingBox())!;
  const strip = (await page.locator('.detail.collapsed').boundingBox())!;
  expect(Math.abs(strip.y - box.y)).toBeLessThan(40); // beside the view, not under it
  await page.getByRole('button', { name: /^Filters/ }).click();
  const drawer = page.getByRole('complementary', { name: 'Filters' });
  await expect(drawer).toHaveClass(/drawer/);
  await expect(page.getByRole('button', { name: 'Hide filters' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.drawer')).toHaveCount(0);
  // Picking a milestone opens the details drawer.
  await page.locator('.pill').first().click();
  await expect(page.locator('.drawer.drawer-detail')).toBeVisible();
});

test('filters survive switching views, and saved views are kept in this browser', async ({ page }) => {
  await page.goto(`/?${Q}&st=public-preview&fam=-Azure`);
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Timeline' }).click();
  await expect(page).toHaveURL(/\/timeline\?.*st=public-preview.*fam=-Azure/);
  await expect(page.getByRole('list', { name: 'Active filters' })).toContainText('not Azure');

  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Quarter' }).click();
  await page.getByRole('button', { name: 'Save view' }).click();
  await page.getByRole('textbox', { name: 'Name for this view' }).fill('My previews');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Filters' })).toContainText('My previews');
  expect(await page.evaluate(() => localStorage.getItem('radar.savedViews'))).toContain('My previews');
});

test('links from before the redesign still work', async ({ page }) => {
  await page.goto('/?sel=Azure&stages=ga&view=timeline');
  await expect(page).toHaveURL(/\/timeline\?fam=Azure&st=ga$/);
  await page.goto('/item/0000000000000000');
  await expect(page).toHaveURL(/\/\?item=0000000000000000/);
  // An unknown feature falls back to the overview.
  await page.goto('/relations?map=3d&item=0000000000000000');
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();
});

test('timeline: zoom, family groups, selected feature strip and overview', async ({ page }) => {
  await page.goto('/timeline');
  await expect(page.getByRole('heading', { name: '2024 – 2028', level: 1 })).toBeVisible();
  const timeline = page.getByRole('region', { name: 'Lifecycle timeline' });
  const first = timeline.locator('.namebtn').first();
  await expect(first).toBeVisible();
  await expect(timeline.locator('.bar').first()).toBeAttached();

  // Selecting a feature fills the strip below and is kept in the URL.
  const second = timeline.locator('.namebtn').nth(1);
  const title = (await second.getAttribute('data-tip'))!;
  await second.click();
  await expect(page).toHaveURL(/\/timeline\?.*item=[0-9a-f]{16}/);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  const strip = page.getByRole('region', { name: title });
  await expect(strip.getByRole('list', { name: 'Lifecycle' }).getByRole('listitem').first()).toBeVisible();
  // ...and the details panel on the right, without a link back to the timeline.
  const detail = page.getByRole('complementary', { name: title });
  await expect(detail.getByRole('heading', { name: title })).toBeVisible();
  await expect(detail.getByRole('link', { name: 'Show on timeline' })).toHaveCount(0);
  await expect(detail.getByRole('link', { name: 'Explore relations' })).toBeVisible();

  // Family groups collapse.
  const group = timeline.locator('.grpbtn').first();
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();

  // It opens on today: the track is scrolled, with the today line in the visible part.
  const track = page.getByRole('region', { name: /^Timeline track/ });
  const todayInView = () =>
    track.evaluate((el) => {
      const line = el.querySelector('.tl-today')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return el.scrollLeft > 0 && line.left > box.left && line.left < box.right;
    });
  expect(await todayInView()).toBe(true);

  // Zoom: a slider with buttons either side; the months shown are kept in the URL.
  const zoom = page.getByRole('group', { name: 'Zoom' });
  const slider = zoom.getByRole('slider', { name: 'Zoom: time shown' });
  await expect(slider).toHaveAttribute('aria-valuetext', '2 years on screen');
  await zoom.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page).toHaveURL(/zoom=1[0-9]\b/);
  await slider.fill('0');
  await expect(slider).toHaveAttribute('aria-valuetext', '5 years on screen');
  await expect(page).toHaveURL(/zoom=60/);
  await expect(zoom.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

  // The overview zooms back in and scrolls to a quarter.
  await page.getByRole('button', { name: /^Q1 2025: [\d,]+ milestones?\. Jump there$/ }).click();
  await expect(slider).toHaveAttribute('aria-valuetext', '2 years on screen');
  await expect(page).not.toHaveURL(/zoom=/);

  // From the strip to the quarter view, with the feature selected there.
  await strip.getByRole('link', { name: 'Open in quarter view' }).click();
  await expect(page).toHaveURL(/localhost:\d+\/\?.*item=[0-9a-f]{16}/);
  await expect(page.getByRole('complementary', { name: title })).toBeVisible();
});

test('compare: quarter pickers, swap, tiles, columns and family chart', async ({ page }) => {
  await page.goto('/compare?qa=2026-Q3&qb=2026-Q4');
  await expect(page.getByRole('heading', { name: 'Compare quarters', level: 1 })).toBeVisible();
  const tiles = page.getByRole('list', { name: 'Milestones, Q3 2026 compared with Q4 2026' });
  await expect(tiles.getByRole('listitem')).toHaveCount(5);
  await expect(tiles).toContainText('Reached GA');
  await expect(page.getByRole('region', { name: 'Q4 2026' })).toContainText(/[\d,]+ milestones?/);
  await expect(page.getByRole('region', { name: 'Milestones by product family' })).toBeVisible();

  await page.getByLabel('Quarter A').selectOption({ label: 'Q2 2026' });
  await expect(page).toHaveURL(/qa=2026-Q2/);
  await page.getByRole('button', { name: 'Swap quarters' }).click();
  await expect(page).toHaveURL(/qa=2026-Q4.*qb=2026-Q2|qb=2026-Q2.*qa=2026-Q4/);

  // An item opens in the Quarter view, in its quarter, selected.
  const link = page.getByRole('region', { name: 'Q4 2026' }).locator('.cmp-item').first();
  const title = (await link.getAttribute('data-tip'))!;
  await link.click();
  await expect(page).toHaveURL(/localhost:\d+\/\?.*item=[0-9a-f]{16}/);
  await expect(page.getByRole('complementary', { name: title })).toBeVisible();
});

test('sources page lists every source and links to its items', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /^Sources/ }).click();
  await expect(page).toHaveURL(/\/sources$/);
  await expect(page.getByRole('heading', { name: 'Sources', level: 2 })).toBeVisible();
  const azure = page.getByRole('article', { name: 'Azure Updates' });
  await expect(azure).toContainText('Up to date');
  await expect(azure).toContainText('Public JSON API');
  await expect(page.getByRole('article', { name: 'Message Center (your tenant)' })).toContainText(
    'Switched off',
  );

  await azure.getByRole('link', { name: 'Show its items' }).click();
  await expect(page).toHaveURL(/\?src=azure/);
  await expect(page.getByRole('list', { name: 'Active filters' })).toContainText('azure');
});

test('relations 3D: fly to, travel, path, neighbourhood and camera controls', async ({ page, request }) => {
  await page.goto('/relations?map=3d');
  await expect(page.locator('.rmap canvas')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();

  // Go to a family and a feature with the dropdowns, without clicking in the map.
  const goto = page.getByRole('group', { name: 'Go to' });
  const featurePick = goto.getByRole('combobox', { name: 'Feature' });
  await expect(featurePick).toBeDisabled();
  await goto.getByRole('combobox', { name: 'Family' }).selectOption('Microsoft 365');
  await expect(page.getByRole('complementary', { name: 'Microsoft 365' })).toBeVisible();
  await expect(featurePick).toBeEnabled();
  const pickValue = await featurePick.locator('option').nth(1).getAttribute('value');
  const pickName = (await featurePick.locator('option').nth(1).textContent())!.trim();
  await featurePick.selectOption(pickValue!);
  await expect(page).toHaveURL(new RegExp(`item=${pickValue}`));
  await expect(page.getByRole('complementary', { name: pickName })).toBeVisible();
  await goto.getByRole('combobox', { name: 'Family' }).selectOption('');
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();

  // Layout: how many features are drawn, spacing, and auto-rotate; all kept in this browser.
  const legend = page.locator('.rel-legend');
  await page.getByRole('group', { name: 'Features drawn' }).getByRole('button', { name: '150' }).click();
  // 150, plus the selected feature and its closest neighbours when they aren't among them.
  await expect(legend).toContainText(/· 1[56]\d of /);
  await page.getByRole('slider', { name: /Spacing/ }).fill('2.5');
  const rotate = page.getByRole('checkbox', { name: 'Auto-rotate the map' });
  await rotate.uncheck();
  await expect(page.getByRole('button', { name: 'Auto-orbit' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(rotate).not.toBeChecked();
  await expect(legend).toContainText(/· 1[56]\d of /);
  await expect(page.getByRole('slider', { name: /Spacing/ })).toHaveValue('2.5');
  await page.getByRole('button', { name: 'Auto-orbit' }).click();
  await expect(rotate).toBeChecked();
  // All: every feature that passes the filters, so no "n of m" note.
  const all = page.getByRole('group', { name: 'Features drawn' }).getByRole('button', { name: 'All' });
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(legend).not.toContainText(' of ');

  // Fly to a family with its jump button.
  const rail = page.getByRole('complementary', { name: 'Filters' });
  await rail.getByRole('button', { name: 'Azure', exact: true }).click();
  const family = page.getByRole('complementary', { name: 'Azure' });
  await expect(family).toContainText('Product family');
  const path = page.getByRole('navigation', { name: 'Path travelled' });
  await expect(path).toContainText('Azure');

  // Travel to one of its features: the URL, the focus card and its connections follow.
  const feature = family.locator('.conn').first();
  const title = (await feature.locator('.conn-name').innerText()).trim();
  await feature.click();
  await expect(page).toHaveURL(/\/relations\?.*item=[0-9a-f]{16}/);
  const card = page.getByRole('complementary', { name: title });
  await expect(card.getByRole('list', { name: 'Lifecycle' })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Part of' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Open in quarter view' })).toBeVisible();

  // The path goes back.
  await path.getByRole('button', { name: 'Azure' }).click();
  await expect(page.getByRole('complementary', { name: 'Azure' })).toBeVisible();
  await expect(page).not.toHaveURL(/item=/);

  // Fly to by search.
  await rail.getByRole('searchbox', { name: 'Find a feature, family or source' }).fill(title.slice(0, 12));
  await rail.getByRole('list', { name: 'Fly to results' }).getByRole('button').first().click();
  await expect(page).toHaveURL(/item=[0-9a-f]{16}/);

  // Neighbourhood and camera controls.
  await rail
    .getByRole('group', { name: 'Neighbourhood depth' })
    .getByRole('button', { name: '1 hop' })
    .click();
  await expect(rail.getByRole('button', { name: '1 hop' })).toHaveAttribute('aria-pressed', 'true');
  const controls = page.getByRole('group', { name: 'Camera controls' });
  const autoOrbit = controls.getByRole('button', { name: 'Auto-orbit' });
  const before = await autoOrbit.getAttribute('aria-pressed');
  await autoOrbit.click();
  await expect(autoOrbit).not.toHaveAttribute('aria-pressed', before!);
  await controls.getByRole('button', { name: 'Back to overview' }).click();
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();

  // The APIs the view reads.
  const graph = await request.get('http://127.0.0.1:7072/api/graph');
  expect(await graph.json()).toHaveProperty('ids');
  const index = await request.get('http://127.0.0.1:7072/api/resources');
  expect(await index.json()).toHaveProperty('items');
});

test('relations 3D: framed in the middle, while turning and after travelling, and smooth', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('radar.relations.autoRotate', 'false'));
  await page.goto('/relations?map=3d');
  const map = page.locator('.rmap');
  await expect(map.locator('canvas')).toBeVisible();
  type Frame = { x0: number; y0: number; x1: number; y1: number };
  const frame = () =>
    map.evaluate((el) => (el as HTMLElement & { mapFrame: () => Frame }).mapFrame()) as Promise<Frame>;
  // The camera eases in: wait until the frame stops changing.
  const settled = async () => {
    let last = '';
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(await frame());
          const same = now === last;
          last = now;
          return same;
        },
        { intervals: [400] },
      )
      .toBe(true);
    return frame();
  };
  const centred = (f: Frame) => {
    expect((f.x0 + f.x1) / 2).toBeGreaterThan(0.4);
    expect((f.x0 + f.x1) / 2).toBeLessThan(0.6);
    expect((f.y0 + f.y1) / 2).toBeGreaterThan(0.3);
    expect((f.y0 + f.y1) / 2).toBeLessThan(0.6);
    // On screen, and filling a good part of it.
    expect(f.x0).toBeGreaterThanOrEqual(0);
    expect(f.x1).toBeLessThanOrEqual(1);
    expect(f.y0).toBeGreaterThanOrEqual(0);
    expect(f.y1).toBeLessThanOrEqual(1);
    expect(f.x1 - f.x0).toBeGreaterThan(0.5);
  };

  centred(await settled());
  // Turning keeps it in place.
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 12; i++) await map.press('ArrowRight');
    centred(await settled());
  }

  // Travelling puts the feature in the middle; Home goes back to the framed overview.
  await page
    .getByRole('group', { name: 'Go to' })
    .getByRole('combobox', { name: 'Family' })
    .selectOption('Azure');
  const pick = page.getByRole('combobox', { name: 'Feature' });
  await pick.selectOption((await pick.locator('option').nth(1).getAttribute('value'))!);
  await settled();
  const at = await page.evaluate(() => {
    const m = document.querySelector('.rmap')!.getBoundingClientRect();
    const r = document.querySelector('.rel-label.focus')!.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - m.left) / m.width, y: (r.top - m.top) / m.height };
  });
  expect(Math.abs(at.x - 0.5)).toBeLessThan(0.05);
  expect(Math.abs(at.y - 0.5)).toBeLessThan(0.1);
  await map.press('Home');
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();
  centred(await settled());

  // The legend folds to one line, and is remembered.
  const toggle = page.getByRole('button', { name: 'Legend' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(page.locator('#rel-legend-keys')).toContainText('Product family');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Legend' })).toHaveAttribute('aria-expanded', 'true');
  centred(await settled());

  // Smooth: hovering across the map and zooming never blocks the page for long.
  await page.evaluate(() => {
    (window as unknown as { longTasks: number[] }).longTasks = [];
    new PerformanceObserver((l) =>
      l
        .getEntries()
        .forEach((e) => (window as unknown as { longTasks: number[] }).longTasks.push(e.duration)),
    ).observe({ type: 'longtask', buffered: false });
  });
  const box = (await map.boundingBox())!;
  for (let i = 0; i < 60; i++)
    await page.mouse.move(
      box.x + 40 + ((i * 37) % (box.width - 80)),
      box.y + 80 + ((i * 53) % (box.height - 160)),
    );
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, i < 5 ? -120 : 120);
  await page.waitForTimeout(500);
  const long = await page.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks);
  expect(Math.max(0, ...long)).toBeLessThan(250);
});

test('watchlist: watch from another view, cards, change feed and alert settings', async ({ page }) => {
  // Watch a feature from the Quarter view's detail panel.
  await page.goto(`/?${Q}`);
  await page.getByRole('region', { name: 'Quarter board, Q4 2026' }).locator('.pill').first().click();
  const title = (await page.locator('#detail-title').textContent())!;
  const watch = page.getByRole('button', { name: `Watch ${title}` });
  await expect(watch).toHaveAttribute('aria-pressed', 'false');
  await watch.click();
  await expect(watch).toHaveAttribute('aria-pressed', 'true');

  await page
    .getByRole('navigation', { name: 'Views' })
    .getByRole('link', { name: /Watchlist/ })
    .click();
  await expect(page).toHaveURL(/\/watchlist/);
  await expect(page.getByRole('heading', { name: 'Watchlist', level: 1 })).toBeVisible();
  const cards = page.locator('.wl-card');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(title);
  await expect(page.getByRole('heading', { name: 'What changed' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Kind of change' }).getByRole('button')).toHaveCount(4);

  // Add another from the picker, then stop watching the first.
  await page.getByRole('searchbox', { name: 'Find a feature to watch' }).fill('an');
  const results = page.getByRole('list', { name: 'Features to watch' });
  await results.getByRole('button').first().click();
  await expect(cards).toHaveCount(2);
  await page.getByRole('button', { name: `Stop watching ${title}` }).click();
  await expect(cards).toHaveCount(1);

  // Alert rules and delivery settings are kept in this browser.
  const settings = page.getByRole('complementary', { name: 'Alert settings' });
  const community = settings.getByRole('button', { name: /Community content appears/ });
  await expect(community).toHaveAttribute('aria-pressed', 'false');
  await community.click();
  await settings
    .getByRole('group', { name: 'Email frequency' })
    .getByRole('button', { name: 'Weekly' })
    .click();
  await settings.getByRole('button', { name: /Microsoft Teams channel/ }).click();
  const hook = settings.getByRole('textbox', { name: 'Channel webhook URL' });
  await hook.fill('http://example.test/hook');
  await expect(hook).toHaveAttribute('aria-invalid', 'true');
  await hook.fill('https://example.test/hook');
  await expect(hook).toHaveAttribute('aria-invalid', 'false');
  await page.reload();
  await expect(cards).toHaveCount(1);
  await expect(community).toHaveAttribute('aria-pressed', 'true');
  await expect(
    settings.getByRole('group', { name: 'Email frequency' }).getByRole('button', { name: 'Weekly' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(hook).toHaveValue('https://example.test/hook');

  // With a card, the feed and the webhook field on screen.
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(
    axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([]);
});

test('topics: the list, a topic page, and similar features in the details panel', async ({ page }) => {
  await page.goto('/topics');
  const list = page.getByRole('list', { name: 'Topics' });
  const first = list.getByRole('link').first();
  await expect(first).toBeVisible();
  const name = await first.locator('.topic-name').innerText();

  // A topic: its members on one timeline.
  await first.click();
  await expect(page).toHaveURL(/\/topics\?.*topic=t[0-9a-f]{11}/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What they share' })).toBeVisible();
  const timeline = page.getByRole('region', { name: `Timeline of ${name}` });
  const row = timeline.locator('.namebtn').first();
  const title = (await row.getAttribute('data-tip'))!;
  await row.click();
  await expect(page).toHaveURL(/item=[0-9a-f]{16}/);

  // The details panel: the topic, and similar features with what they share.
  const detail = page.getByRole('complementary', { name: title });
  await expect(detail.getByRole('heading', { name: 'Similar features' })).toBeVisible();
  await expect(detail.locator('.similar-topic', { hasText: name })).toBeVisible();
  const similar = detail.locator('.similar-list .conn').first();
  await expect(similar.locator('.conn-why')).toHaveText(/same product|both mention|reads alike/);
  const other = await similar.locator('.conn-name').innerText();
  await similar.click();
  await expect(page.getByRole('complementary', { name: other })).toBeVisible();

  // Back to the list: find, sort and narrow.
  await page.getByRole('link', { name: '‹ All topics' }).click();
  await expect(list).toBeVisible();
  const word = name.split(/[ ·,]+/)[0]!;
  await page.getByRole('searchbox', { name: 'Find a topic' }).fill(word);
  await expect(list.getByRole('link').first()).toContainText(word);
  const sort = page.getByRole('group', { name: 'Sort topics' }).getByRole('button', { name: 'A–Z' });
  await sort.click();
  await expect(sort).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('checkbox', { name: 'Only topics across families' }).check();
});

test('relations: the neighbourhood of a feature, and the experimental 3D map', async ({ page }) => {
  await page.goto('/relations');
  await expect(page.getByRole('heading', { name: 'Pick a feature to start' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a feature' }).fill('Copilot Studio');
  await page.getByRole('list', { name: 'Matching features' }).getByRole('button').first().click();
  await expect(page).toHaveURL(/\/relations\?.*item=[0-9a-f]{16}/);

  // Similar features around it, each saying why; one moves to the middle.
  const map = page.getByRole('group', { name: /^Features like / });
  await expect(map).toBeVisible();
  const node = map.getByRole('button').first();
  await expect(node).toHaveAttribute('aria-label', /% alike/);
  await node.focus();
  await expect(page.locator('.hood-caption')).toContainText('% alike');
  const before = await map.getAttribute('aria-label');
  await node.press('Enter');
  await expect(map).not.toHaveAttribute('aria-label', before!);
  await expect(page.getByRole('navigation', { name: 'Path' })).toBeVisible();

  // The 3D map, marked experimental, and back.
  await page.getByRole('button', { name: /3D map/ }).click();
  await expect(page).toHaveURL(/map=3d/);
  await expect(page.locator('.rmap canvas')).toBeVisible();
  await expect(page.getByText('Experimental').first()).toBeVisible();
  await page.getByRole('button', { name: 'Back to the neighbourhood' }).click();
  await expect(page.getByRole('group', { name: /^Features like / })).toBeVisible();
});

const A11Y_PAGES = [
  { name: 'quarter', url: `/?${Q}`, ready: 'region' },
  { name: 'quarter, filtered', url: `/?${Q}&st=ga&fam=-Azure&lanes=status`, ready: 'region' },
  { name: 'timeline', url: '/timeline?st=public-preview&zoom=2y', ready: 'region' },
  { name: 'compare', url: '/compare?qa=2026-Q3&qb=2026-Q4', ready: 'region' },
  { name: 'sources', url: '/sources', ready: 'article' },
  { name: 'topics', url: '/topics', ready: 'list' },
  { name: 'relations', url: '/relations', ready: 'complementary' },
  { name: 'relations 3D', url: '/relations?map=3d', ready: 'complementary' },
  { name: 'watchlist', url: '/watchlist', ready: 'complementary' },
  { name: 'simple', url: '/simple', ready: 'main' },
] as const;

// Both themes: dark (the design's default) and light.
for (const theme of ['dark', 'light'] as const)
  for (const { name, url, ready } of A11Y_PAGES)
    test(`no serious accessibility violations (${name}, ${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('radar.theme', t), theme);
      await page.goto(url);
      await expect(page.getByRole(ready).first()).toBeVisible();
      if (name.startsWith('quarter')) await expect(page.locator('.pill').first()).toBeVisible();
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(
        serious.map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(' | ')}`,
        ),
      ).toEqual([]);
    });

test('explanation bubbles: on hover and on keyboard focus', async ({ page }) => {
  await page.goto(`/?${Q}`);
  await expect(page.locator('.pill').first()).toBeVisible();
  const tip = page.getByRole('tooltip');

  // Hover: the bubble explains the view, and the link is described by it.
  const topics = page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Topics' });
  await topics.hover();
  await expect(tip).toContainText('grouped by subject');
  await expect(topics).toHaveAttribute('aria-describedby', 'app-tip');
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await expect(topics).not.toHaveAttribute('aria-describedby', /app-tip/);

  // The status legend explains each shape in plain words.
  await page.getByRole('list', { name: 'Legend' }).getByText('Public preview').hover();
  await expect(tip).toContainText('anyone can try it');
  await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();

  // Keyboard: tabbing onto a button shows its bubble straight away.
  await page.getByRole('button', { name: 'Comfortable' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Compact' })).toBeFocused();
  await expect(tip).toContainText('more features fit');
});
