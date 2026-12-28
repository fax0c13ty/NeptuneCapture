import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { OverlayHUD } from '../components/OverlayHUD';
import styles from '../components/hud.css?inline';

export default defineContentScript({
  registration: 'runtime',
  cssInjectionMode: 'manual',
  main(ctx) {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
    shadow.adoptedStyleSheets = [sheet];
    const container = document.createElement('div');
    shadow.append(container);
    document.documentElement.append(host);
    const root = createRoot(container);
    const close = () => ctx.notifyInvalidated();
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id === browser.runtime.id && message === 'neptune:close') {
        respond(true);
        close();
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    const observer = new MutationObserver(() => { if (!host.isConnected) close(); });
    observer.observe(document.documentElement, { childList: true });
    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(onMessage);
      observer.disconnect();
      root.unmount();
      host.remove();
    });
    root.render(<OverlayHUD host={host} shadow={shadow} close={close} />);
  },
});
