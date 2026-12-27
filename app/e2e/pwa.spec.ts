import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

test('the installed service worker precaches the production shell and lazy chunks', async ({
  page,
  context,
}) => {
  await page.goto('./');
  const manifest = page.locator('link[rel="manifest"]');
  const manifestUrl = await manifest.evaluate((link: HTMLLinkElement) => link.href);
  const manifestResponse = await page.request.get(manifestUrl);
  expect(manifestResponse.ok()).toBe(true);
  const metadata = await manifestResponse.json();
  expect(metadata).toMatchObject({ display: 'standalone', start_url: './' });
  const startUrl = new URL(metadata.start_url, manifestUrl);
  expect(new URL(metadata.id, startUrl.origin).href).toBe(startUrl.href);

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      });
    }
  });

  const cachedPaths = await page.evaluate(async () => {
    const cacheName = (await caches.keys()).find((key) => key.startsWith('synotes-shell:'));
    if (!cacheName) throw new Error('Missing Synotes application cache');
    const cache = await caches.open(cacheName);
    return (await cache.keys()).map((request) => {
      return new URL(request.url).pathname.slice(new URL('.', location.href).pathname.length);
    });
  });
  const assets = await readdir(resolve(import.meta.dirname, '../dist/assets'));
  expect(assets.length).toBeGreaterThan(1);
  expect(cachedPaths).toEqual(
    expect.arrayContaining([
      'index.html',
      'manifest.webmanifest',
      'icon-192.png',
      'icon-512.png',
      'apple-touch-icon.png',
      ...assets.map((file) => `assets/${file}`),
    ]),
  );
  expect(cachedPaths).not.toContain('oauth.html');

  await context.setOffline(true);
  const response = await page.reload({ waitUntil: 'load' });
  expect(response?.fromServiceWorker()).toBe(true);
  expect(response?.ok()).toBe(true);
  const responses = await page.evaluate(
    async (paths) =>
      Promise.all(
        paths.map(async (path) => {
          const response = await fetch(path);
          return { path, status: response.status };
        }),
      ),
    cachedPaths,
  );
  expect(responses.every(({ status }) => status === 200)).toBe(true);

  const uncachedPaths = await page.evaluate(async () => {
    const paths = ['./oauth.html', './api/pwa-test', './?code=test&state=test'];
    return Promise.all(
      paths.map((path) =>
        fetch(path).then(
          () => false,
          () => true,
        ),
      ),
    );
  });
  expect(uncachedPaths).toEqual([true, true, true]);
  await expect(page.goto('./oauth.html')).rejects.toThrow();
});
