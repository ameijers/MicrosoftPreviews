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
  const title = (await pill.getAttribute('title'))!;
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

  // CSV export downloads a file with a header row.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /^Export \d+ features as CSV$/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('preview-radar.csv');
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
  await page.goto('/relations?item=0000000000000000');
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
  const title = (await second.getAttribute('title'))!;
  await second.click();
  await expect(page).toHaveURL(/\/timeline\?.*item=[0-9a-f]{16}/);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  const strip = page.getByRole('region', { name: title });
  await expect(strip.getByRole('list', { name: 'Lifecycle' }).getByRole('listitem').first()).toBeVisible();

  // Family groups collapse.
  const group = timeline.locator('.grpbtn').first();
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();

  // The overview zooms in and scrolls to a quarter; zoom is kept in the URL.
  await page.getByRole('button', { name: /^Q1 2025: [\d,]+ milestones?\. Jump there$/ }).click();
  await expect(page).toHaveURL(/zoom=2y/);
  await page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: '1 year' }).click();
  await expect(page).toHaveURL(/zoom=1y/);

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
  const title = (await link.getAttribute('title'))!;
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
  await page.goto('/relations');
  await expect(page.locator('.rmap canvas')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'The whole map' })).toBeVisible();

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

const A11Y_PAGES = [
  { name: 'quarter', url: `/?${Q}`, ready: 'region' },
  { name: 'quarter, filtered', url: `/?${Q}&st=ga&fam=-Azure&lanes=status`, ready: 'region' },
  { name: 'timeline', url: '/timeline?st=public-preview&zoom=2y', ready: 'region' },
  { name: 'compare', url: '/compare?qa=2026-Q3&qb=2026-Q4', ready: 'region' },
  { name: 'sources', url: '/sources', ready: 'article' },
  { name: 'relations 3D', url: '/relations', ready: 'complementary' },
  { name: 'watchlist', url: '/watchlist', ready: 'complementary' },
] as const;

// The redesign is dark only (design/DESIGN.md).
for (const { name, url, ready } of A11Y_PAGES)
  test(`no serious accessibility violations (${name})`, async ({ page }) => {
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
