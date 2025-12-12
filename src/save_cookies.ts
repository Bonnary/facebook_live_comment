import fs from 'fs';
import path from 'path';
import readline from 'readline';
import puppeteer from 'puppeteer';

async function waitForEnter(promptMessage = 'Press Enter after you finish logging in...') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise<void>((resolve) => {
    rl.question(`${promptMessage}\n`, () => {
      rl.close();
      resolve();
    });
  });
}

async function main() {
  console.log('Launching browser (headful)...');
  const browser = await puppeteer.launch({ headless: false, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 800 });

  const loginUrl = 'https://www.facebook.com/login';
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded' });

  const email = process.env.FACEBOOK_EMAIL;
  const password = process.env.FACEBOOK_PASSWORD;

  if (email && password) {
    console.log('Environment credentials detected — attempting automatic login.');
    try {
      await page.waitForSelector('#email', { timeout: 5000 });
      await page.type('#email', email, { delay: 50 });
      await page.type('#pass', password, { delay: 50 });
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {}),
        page.click('button[name="login"], button[type="submit"]'),
      ]);
      console.log('Automatic login attempt finished — please verify in the opened browser.');
    } catch (err) {
      console.warn('Automatic login failed or selectors changed. Falling back to manual login.');
    }
  } else {
    console.log('No env credentials found. Please log in manually in the opened browser.');
  }

  await waitForEnter();

  // After login, save cookies
  const cookies = await page.cookies();
  const outPath = path.resolve(process.cwd(), 'fb_cookies.json');
  fs.writeFileSync(outPath, JSON.stringify(cookies, null, 2), { encoding: 'utf8' });
  console.log(`Saved ${cookies.length} cookies to ${outPath}`);

  await browser.close();
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
