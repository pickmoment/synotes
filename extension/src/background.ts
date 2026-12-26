import { keyFor, makeSource, pendingFor } from './source.ts';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'collect',
    title: 'Synotes로 선택한 글 담기',
    contexts: ['selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
});

chrome.action.onClicked.addListener((tab) => {
  void chrome.sidePanel.open({ windowId: tab.windowId });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'collect' || !tab || !info.selectionText?.trim()) return;
  // Open synchronously while the menu click is still a user action. The panel
  // can pick up its pending text whether it was already open or starts later.
  void chrome.sidePanel.open({ windowId: tab.windowId });
  const item = makeSource(info.selectionText, tab.title, info.pageUrl);
  void chrome.storage.session.set({ [pendingFor(tab.windowId) + item.id]: item });
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const keys = Object.keys(await chrome.storage.session.get(null));
  await chrome.storage.session.remove(
    keys.filter((k) => k === keyFor(windowId) || k.startsWith(pendingFor(windowId))),
  );
});
