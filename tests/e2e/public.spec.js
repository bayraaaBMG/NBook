// Signed-out experience on desktop, Android and iPhone viewports: every page loads without JS
// errors or CSP violations, fits the screen (no sideways scrolling), has no critical a11y issues,
// and protected pages send the visitor to sign-in.
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { useEmulator, watchErrors } = require('./helpers');

const PAGES = [
  { path: '/', name: 'Нүүр' },
  { path: '/library', name: 'Номын сан' },
  { path: '/privacy', name: 'Нууцлал' },
  { path: '/terms', name: 'Үйлчилгээний нөхцөл' },
];

test.beforeEach(async ({ context }) => { await useEmulator(context); });

for (const pg of PAGES) {
  test(`${pg.name} (${pg.path}) loads cleanly and fits the screen`, async ({ page }) => {
    const errors = watchErrors(page);
    const res = await page.goto(pg.path);
    expect(res.status()).toBe(200);
    await page.waitForLoadState('networkidle').catch(() => {});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, 'horizontal overflow in px').toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test(`${pg.name} has no critical accessibility violations`, async ({ page }) => {
    await page.goto(pg.path);
    await page.waitForLoadState('domcontentloaded');
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter((v) => v.impact === 'critical');
    const summary = critical.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`);
    expect(summary).toEqual([]);
  });
}

test('protected pages redirect to sign-in and keep the destination', async ({ page }) => {
  for (const [path, next] of [['/editor?book=abc123', 'editor?book=abc123'], ['/books', 'books'], ['/visual-studio', 'visual-studio']]) {
    await page.goto(path);
    await page.waitForURL(/auth=required|next=/, { timeout: 15_000 });
    await expect(page.locator('#m-login')).toBeVisible();
    await expect(page.locator('#login-info')).toContainText('нэвтэрнэ үү');
    expect(new URL(page.url()).searchParams.get('next')).toBe(next);
  }
});

test('template gallery shows the real template count', async ({ page }) => {
  await page.goto('/');
  const real = await page.evaluate(() => TEMPLATES.length);
  expect(real).toBeGreaterThan(0);
  await page.evaluate(() => { activeGenre = 'Бүгд'; document.getElementById('tplSearch').value = ''; renderTplGrid(); });
  await expect(page.locator('#tplCount')).toHaveText(String(real));
});

test('password reset gives a neutral confirmation', async ({ page }) => {
  await page.goto('/?auth=required');
  await page.fill('#login-email', 'nobody-here@example.test');
  await page.getByRole('button', { name: 'Нууц үгээ мартсан уу?' }).click();
  await expect(page.locator('#login-info')).toContainText('сэргээх холбоос');
});

test('/editor.html redirects to the clean URL', async ({ page }) => {
  const res = await page.request.get('/editor.html', { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers()['location']).toBe('/editor');
});

test('security headers are present', async ({ page }) => {
  const res = await page.request.get('/');
  const h = res.headers();
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['content-security-policy-report-only']).toContain("object-src 'none'");
});
