import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import chromium from '@sparticuz/chromium';

const require = createRequire(import.meta.url);
const browserPath = process.env.INCIRA_TEST_CHROMIUM
  || (process.platform === 'linux' ? await chromium.executablePath() : '');
const run = spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, INCIRA_TEST_CHROMIUM: browserPath }
});
if (run.error) throw run.error;
process.exit(run.status ?? 1);
