const { test, expect, devices } = require('@playwright/test');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const sandbox = 'https://incira-order-test.invalid/';
test.use({
  ...devices['iPhone 13'],
  defaultBrowserType: 'chromium',
  ...(process.env.INCIRA_TEST_CHROMIUM
    ? { launchOptions: { executablePath: process.env.INCIRA_TEST_CHROMIUM } }
    : {})
});

test.beforeEach(async ({ page }) => {
  const html = await readFile(path.join(__dirname, '..', 'index.html'), 'utf8');
  await page.route('**/*', (route) => route.request().url() === sandbox
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    : route.abort());
  await page.addInitScript(() => {
    sessionStorage.setItem('taraf_intro', '1');
    window.__inciraHandoffs = [];
    window.open = (url) => {
      window.__inciraHandoffs.push(String(url));
      return null;
    };
  });
  await page.goto(sandbox);
});

const handoffs = (page) => page.evaluate(() => window.__inciraHandoffs);
const submit = (page) => page.locator('#orderForm button[type="submit"]');
async function fillOrder(page) {
  await page.locator('#name').fill('عميل تجريبي');
  await page.locator('#service').selectOption({ label: 'دعوة رقمية' });
  await page.locator('#quantity').fill('24');
  await page.locator('#details').fill('نص تجريبي، بدون إرسال');
}

test('blocks an incomplete order', async ({ page }) => {
  await submit(page).click();
  expect(await handoffs(page)).toHaveLength(0);
  expect(await page.locator('#orderForm').evaluate(form => form.checkValidity())).toBe(false);
});

test('a fast double tap creates only one WhatsApp handoff', async ({ page }) => {
  await fillOrder(page);
  await submit(page).evaluate(button => { button.click(); button.click(); });
  const urls = await handoffs(page);
  expect(urls).toHaveLength(1);
  const url = new URL(urls[0]);
  expect(url.origin).toBe('https://wa.me');
  expect(url.pathname).toBe('/971507538825');
  expect(url.searchParams.get('text')).toContain('الاسم: عميل تجريبي');
  expect(url.searchParams.get('text')).toContain('الخدمة: دعوة رقمية');
  expect(url.searchParams.get('text')).toContain('24');
});

test('an edited request can be submitted immediately', async ({ page }) => {
  await fillOrder(page);
  await submit(page).evaluate(button => {
    button.click();
    document.querySelector('#details').value = 'تفاصيل جديدة';
    button.click();
  });
  const urls = await handoffs(page);
  expect(urls).toHaveLength(2);
  expect(new URL(urls[1]).searchParams.get('text')).toContain('تفاصيل جديدة');
});

test('the same request can be retried after the double-tap window', async ({ page }) => {
  await page.clock.install();
  await fillOrder(page);
  await submit(page).evaluate(button => button.click());
  await page.clock.fastForward(1600);
  await submit(page).evaluate(button => button.click());
  expect(await handoffs(page)).toHaveLength(2);
});
