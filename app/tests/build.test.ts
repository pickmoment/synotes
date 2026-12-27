import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { build } from 'vite';

const configFile = resolve(import.meta.dirname, '../vite.config.ts');

const modes = [
  { mode: 'production', drive: true, dropbox: true },
  { mode: 'local-only', drive: false, dropbox: false },
  { mode: 'drive', drive: true, dropbox: false },
  { mode: 'dropbox', drive: false, dropbox: true },
];

test('production variants emit only enabled provider modules and static assets', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'synotes-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'public'));
  await mkdir(join(root, 'src', 'cloud'), { recursive: true });
  await Promise.all([
    writeFile(join(root, 'index.html'), '<script type="module" src="/src/main.js"></script>'),
    writeFile(
      join(root, 'src', 'main.js'),
      `
      if (__DRIVE__) globalThis.drive = () => import('./cloud/drive.js');
      if (__DROPBOX__) globalThis.dropbox = () => import('./cloud/dropbox.js');
      globalThis.local = () => import('./local.js');
    `,
    ),
    writeFile(join(root, 'src', 'cloud', 'drive.js'), 'export default "DRIVE_PROVIDER";'),
    writeFile(join(root, 'src', 'cloud', 'dropbox.js'), 'export default "DROPBOX_PROVIDER";'),
    writeFile(join(root, 'src', 'local.js'), 'export default "LOCAL_MODULE";'),
    writeFile(join(root, 'public', 'oauth.html'), '<title>OAuth callback</title>'),
    writeFile(join(root, 'public', 'app-icon.png'), 'sample icon'),
  ]);

  for (const { mode, drive, dropbox } of modes) {
    await t.test(mode, async () => {
      await build({ configFile, root, mode, logLevel: 'silent' });
      const dist = join(root, 'dist');
      const assets = await readdir(join(dist, 'assets'));
      assert.equal(
        assets.some((file) => file.startsWith('drive-')),
        drive,
      );
      assert.equal(
        assets.some((file) => file.startsWith('dropbox-')),
        dropbox,
      );
      const chunks = (
        await Promise.all(assets.map((file) => readFile(join(dist, 'assets', file), 'utf8')))
      ).join('\n');
      assert.equal(chunks.includes('DRIVE_PROVIDER'), drive);
      assert.equal(chunks.includes('DROPBOX_PROVIDER'), dropbox);
      assert.ok(chunks.includes('LOCAL_MODULE'));
      assert.equal((await readdir(dist)).includes('oauth.html'), dropbox);
      const worker = await readFile(join(dist, 'sw.js'), 'utf8');
      assert.ok(worker.includes('"index.html"'));
      assert.ok(worker.includes('"app-icon.png"'));
      for (const file of assets) assert.ok(worker.includes(`"assets/${file}"`));
      assert.ok(!worker.includes('"oauth.html"'));
      assert.match(await readFile(join(dist, 'index.html'), 'utf8'), /src="\.\/assets\//);
    });
  }

  await t.test('a disabled provider cannot be imported unconditionally', async () => {
    await writeFile(
      join(root, 'src', 'main.js'),
      "globalThis.provider = () => import('./cloud/drive.js');",
    );
    await assert.rejects(
      build({ configFile, root, mode: 'local-only', logLevel: 'silent' }),
      /contains the disabled drive provider/,
    );
  });
});

test('Synotes has a stable app ID and deployment-relative launch and icon paths', async () => {
  const publicDir = resolve(import.meta.dirname, '../public');
  const manifest = JSON.parse(await readFile(join(publicDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.id, '/synotes/');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    const [width, height] = icon.sizes.split('x').map(Number);
    const png = await readFile(join(publicDir, icon.src));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  const usableIcons = manifest.icons.filter((icon: { purpose?: string }) => icon.purpose === 'any');
  assert.ok(usableIcons.some((icon: { sizes: string }) => icon.sizes === '192x192'));
  assert.ok(usableIcons.some((icon: { sizes: string }) => icon.sizes === '512x512'));
  assert.ok(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable'));
  const appleIcon = await readFile(join(publicDir, 'apple-touch-icon.png'));
  assert.equal(appleIcon.readUInt32BE(16), 180);
  assert.equal(appleIcon.readUInt32BE(20), 180);
});
