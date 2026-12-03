import { chromium } from 'playwright';
const jobs = JSON.parse(process.argv[2]); // [[url, outPath, fullPage], ...]
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
for (const [url, out, full] of jobs) {
  const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out, fullPage: !!full });
  console.log('SHOT', resp?.status(), page.url(), '->', out);
}
await browser.close();
