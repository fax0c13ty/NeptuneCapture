import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

export default defineBackground(() => {
  browser.action.onClicked.addListener(async tab => {
    const tabId = tab.id;
    if (tabId == null) return;
    let failed = false;
    try {
      const closed = await browser.tabs.sendMessage(tabId, 'neptune:close', { frameId: 0 }).catch(() => false);
      if (!closed) {
        await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/capture.js'] });
      }
    } catch {
      failed = true;
    }
    await Promise.allSettled([
      browser.action.setBadgeText({ tabId, text: failed ? '!' : '' }),
      browser.action.setTitle({ tabId, title: failed ? `Neptune Capture: ${browser.i18n.getMessage('restricted')}` : 'Neptune Capture' }),
    ]);
  });
});
