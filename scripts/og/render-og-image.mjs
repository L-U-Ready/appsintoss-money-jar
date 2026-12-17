// OG 이미지(1200x600 PNG)를 og-image.html에서 다시 찍는다. macOS의 Google Chrome을 headless로 쓴다.
// 사용: node scripts/og/render-og-image.mjs [chrome 경로]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = pathToFileURL(resolve(here, 'og-image.html')).href;
const output = resolve(here, '../../assets/og/money-jar-og.png');
const chrome = process.argv[2] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

mkdirSync(dirname(output), { recursive: true });
execFileSync(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1200,600',
  `--screenshot=${output}`,
  source,
]);
console.log(`OG image written: ${output}`);
