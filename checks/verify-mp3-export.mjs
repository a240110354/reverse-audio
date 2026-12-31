// Runs against a local production build (or an explicitly supplied preview).
// Requires Playwright and FFmpeg on the test computer. The input is test tones.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const tmp = mkdtempSync(join(tmpdir(), 'reverse-audio-qa-'));
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  headless: true,
});
try {
  const source = join(tmp, 'tone-test.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    'aevalsrc=if(lt(t\\,1)\\,0.18*sin(2*PI*440*t)\\,0.18*sin(2*PI*880*t)):s=48000:d=2',
    '-ac', '2', source]);
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, acceptDownloads: true });
    await context.route('**/*', (route) => {
      const host = new URL(route.request().url()).hostname;
      return host === '127.0.0.1' || host === 'localhost' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('http://127.0.0.1:3135/');
    const deck = page.locator('[data-capability="reverse-audio-tool"]');
    await deck.locator('input[type=file]').setInputFiles(source);
    const play = deck.getByRole('button', { name: 'Play reversed' });
    await play.click();
    await deck.getByRole('button', { name: 'Pause playback' }).waitFor();
    for (const ext of ['mp3', 'wav']) {
      const control = deck.getByText('Download ' + ext.toUpperCase(), { exact: true });
      const pending = page.waitForEvent('download');
      await control.click();
      const download = await pending;
      assert.equal(download.suggestedFilename(), 'tone-test-reversed.' + ext);
      const dest = join(tmp, width + '.' + ext);
      await download.saveAs(dest);
      const [info] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', dest])).streams;
      assert.equal(info.codec_name, ext === 'mp3' ? 'mp3' : 'pcm_s16le');
      assert.equal(info.channels, 2);
      assert.ok(Math.abs(Number(info.duration) - 2) < 0.12);
      const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', dest, '-ac', '1', '-ar', '48000', '-f', 's16le', '-']);
      const crossings = (from) => {
        let count = 0;
        for (let i = from * 48000; i < (from + 0.25) * 48000; i++) {
          if (pcm.readInt16LE(i * 2) <= 0 && pcm.readInt16LE((i + 1) * 2) > 0) count++;
        }
        return count * 4;
      };
      assert.ok(Math.abs(crossings(0.25) - 880) < 20);
      assert.ok(Math.abs(crossings(1.25) - 440) < 20);
    }
    assert.ok(readFileSync(join(tmp, width + '.mp3')).length < readFileSync(join(tmp, width + '.wav')).length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await deck.getByRole('button', { name: 'Choose a different file' }).click();
    await deck.getByRole('button', { name: 'Choose audio file' }).waitFor();
    assert.equal(await deck.getByText('Download MP3', { exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS: playback, real reversed MP3 + WAV downloads, reset, no overflow at ' + width + 'px');
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
