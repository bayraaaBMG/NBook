// Unit tests for js/sanitize.js, run in a real browser (it relies on DOMParser).
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'pure unit tests — one browser is enough');
  await page.goto('/privacy');
  await page.addScriptTag({ url: '/js/sanitize.js' });
});

const cases = [
  ['<p>Сайн <b>уу</b></p>', '<p>Сайн <b>уу</b></p>'],
  ['<img src=x onerror=alert(1)>', ''],
  ['<img src="https://example.com/a.png" onerror="x()">', '<img src="https://example.com/a.png">'],
  ['<script>alert(1)</script><p>ok</p>', '<p>ok</p>'],
  ['<a href="javascript:alert(1)">x</a>', '<a>x</a>'],
  ['<a href="https://ex.mn">x</a>', '<a href="https://ex.mn" target="_blank" rel="noopener noreferrer">x</a>'],
  ['<svg><circle onload=alert(1)></circle></svg><p>t</p>', '<p>t</p>'],
  ['<p style="color:red;background:url(javascript:x)">t</p>', '<p style="color: red">t</p>'],
  ['<iframe src="https://evil"></iframe>', ''],
  ['<div onclick="x()" class="ed-img-block align-center">a</div>', '<div class="ed-img-block align-center">a</div>'],
  ['<custom-el>keep text</custom-el>', 'keep text'],
  ['<figure class="ed-img-block" data-storage-path="users/u1/books/b/images/x.png" contenteditable="false"><img src="https://firebasestorage.googleapis.com/x"></figure>',
   '<figure class="ed-img-block" data-storage-path="users/u1/books/b/images/x.png" contenteditable="false"><img src="https://firebasestorage.googleapis.com/x"></figure>'],
  ['<p>a</p><!-- comment --><p>b</p>', '<p>a</p><p>b</p>'],
  ['<form action="https://evil"><input name=p></form><p>x</p>', '<p>x</p>'],
];

for (const [input, expected] of cases) {
  test(`sanitize ${JSON.stringify(input).slice(0, 60)}`, async ({ page }) => {
    const out = await page.evaluate((s) => window.NBookSanitize.html(s), input);
    expect(out).toBe(expected);
  });
}

test('sanitizing does not execute handlers during parsing', async ({ page }) => {
  await page.evaluate(() => window.NBookSanitize.html('<img src=x onerror="window.__ran=1"><svg onload="window.__ran=2">'));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__ran)).toBeUndefined();
});

test('text() escapes HTML', async ({ page }) => {
  expect(await page.evaluate(() => window.NBookSanitize.text('<b>"x" & \'y\'</b>'))).toBe('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
});
