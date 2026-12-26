import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallStatus = { installed: boolean; canInstall: boolean };

const defaultStatus: InstallStatus = { installed: false, canInstall: false };
let status = defaultStatus;
let installPrompt: InstallPrompt | undefined;
let registered = false;
const listeners = new Set<() => void>();

function updateStatus(installed: boolean) {
  const canInstall = !installed && !!installPrompt;
  if (status.installed === installed && status.canInstall === canInstall) return;
  status = { installed, canInstall };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function install() {
  const prompt = installPrompt;
  if (!prompt || status.installed) return;
  installPrompt = undefined;
  updateStatus(false);
  try {
    const { outcome } = await prompt.prompt();
    if (outcome === 'accepted') updateStatus(true);
  } catch (error) {
    console.warn('Synotes install prompt failed', error);
  }
}

export function useInstall(): InstallStatus & { install: () => Promise<void> } {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => status,
    () => defaultStatus,
  );
  return { ...snapshot, install };
}

export function registerPwa(): void {
  if (registered) return;
  registered = true;

  const standalone = window.matchMedia('(display-mode: standalone)');
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
  updateStatus(standalone.matches || iosStandalone === true);
  standalone.addEventListener('change', (event) => updateStatus(event.matches));
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event as InstallPrompt;
    updateStatus(status.installed);
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    updateStatus(true);
  });

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const url = new URL('./sw.js', document.baseURI);
    void navigator.serviceWorker.register(url, { updateViaCache: 'none' }).catch((error: unknown) => {
      console.warn('Synotes service worker registration failed', error);
    });
  }
}
