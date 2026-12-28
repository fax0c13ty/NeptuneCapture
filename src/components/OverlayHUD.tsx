import { browser } from 'wxt/browser';
import { messages } from './messages';
import { useEffect, useMemo, useRef, useState } from 'react';
import { roles } from '../core/colors';
import type { Captured } from '../core/component';
import { extractDesignSystem, type DesignDNA } from '../core/extractor';
import { enableDrag, startInspector } from '../core/inspector';
import { buildPrompt } from '../core/prompt';

const paths = {
  pointer: 'M3 2L21 12L13 14L18 21L14 23L9 16L4 21Z',
  close: 'M5 5L19 19M19 5L5 19',
  moon: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6M12 12h.01',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  check: 'M4 12l5 5L20 6',
  pause: 'M8 5v14m8-14v14',
  refresh: 'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name === 'pause' ? 4 : 2.1} strokeLinejoin="round" strokeLinecap="round">
    <path d={paths[name]} />
  </svg>;
}

function Summary({ dna, t }: { dna: DesignDNA; t: typeof messages.en }) {
  const colors = roles.flatMap(role => dna.colors[role].map(color => ({ role, ...color })));
  const fonts = dna.typography.body ?? dna.typography.p ?? Object.values(dna.typography)[0];
  const radii = [...new Set(Object.values(dna.radii).flat())].sort((a, b) => parseFloat(a) - parseFloat(b));
  return <div className="summary grid gap-[9px]">
    {colors.length > 0 && <div className="swatches flex gap-[4px]">
      {colors.map(({ role, hex, percent }) => {
        const title = `${role}: ${hex} · ${percent}%`;
        return <span className="flex-1" role="img" key={role + hex} title={title} aria-label={title}
          style={{ backgroundColor: hex }} />;
      })}
    </div>}
    <dl className="grid gap-x-[12px] gap-y-[6px]">
      {fonts?.[0] && <><dt>{t.font}</dt><dd title={fonts[0]}>{fonts[0].split(';')[0]}</dd></>}
      {radii.length > 0 && <><dt>{t.radius}</dt><dd title={radii.join(' · ')}>{radii.join(' · ')}</dd></>}
      <dt>{t.structure}</dt><dd>{dna.blueprint.length} {t.sections} · {Object.keys(dna.variables).length} CSS vars</dd>
    </dl>
  </div>;
}

async function writePrompt(shadow: ShadowRoot, field: HTMLTextAreaElement) {
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    // HTTP pages can lack the async Clipboard API.
    const previous = shadow.activeElement;
    field.select();
    if (!document.execCommand('copy')) throw new Error('Clipboard denied');
    if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
  }
}

type Props = { host: HTMLElement; shadow: ShadowRoot; close: () => void };
type Mode = 'global' | 'sniper' | 'paused';

export function OverlayHUD({ host, shadow, close }: Props) {
  const panel = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [dark, setDark] = useState(false);
  const [mode, setMode] = useState<Mode>('global');
  const [captures, setCaptures] = useState<Captured[]>([]);
  const [revision, setRevision] = useState(0);
  const [dna, setDna] = useState<DesignDNA | null>(null);
  const [error, setError] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'ok' | 'failed'>('idle');
  const prompt = useMemo(() => dna ? buildPrompt(dna, captures) : '', [dna, captures]);
  const picking = mode === 'sniper';
  const global = mode === 'global';

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const frame = requestAnimationFrame(() => {
      extractDesignSystem(host, signal).then(data => {
        if (!signal.aborted) setDna(data);
      }).catch(() => {
        if (!signal.aborted) setError(true);
      });
    });
    return () => { cancelAnimationFrame(frame); controller.abort(); };
  }, [host, revision]);

  useEffect(() => {
    if (panel.current && header.current) return enableDrag(panel.current, header.current);
  }, []);

  useEffect(() => {
    if (!picking) return;
    return startInspector(host, shadow, item => setCaptures(list => [...list, item]));
  }, [picking, host, shadow]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing || global) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) setMode(current => current === 'sniper' ? 'paused' : 'sniper');
    }, { capture: true, signal });
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown']) {
      shadow.addEventListener(type, event => event.stopPropagation(), { signal });
    }
    return () => controller.abort();
  }, [global, shadow]);

  useEffect(() => {
    if (copy === 'idle') return;
    const timeout = window.setTimeout(() => setCopy('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [copy]);

  const [lang, setLang] = useState<'ru' | 'en'>(() => browser.i18n.getUILanguage().startsWith('ru') ? 'ru' : 'en');
  useEffect(() => {
    let mounted = true;
    browser.storage.local.get('language').then(({ language }) => {
      if (mounted && (language === 'ru' || language === 'en')) setLang(language);
    });
    return () => { mounted = false; };
  }, []);
  const t = messages[lang];
  const next = lang === 'ru' ? 'en' : 'ru';
  const themeLabel = dark ? t.light : t.dark;
  return <aside ref={panel} lang={lang} aria-label="Neptune Capture" data-theme={dark ? 'dark' : 'light'}
    className="hud flex flex-col">
    <header ref={header} className="flex items-center gap-[10px]">
      <Icon name="pointer" />
      <h1 className="flex-1">Neptune Capture</h1>
      <button className="square tactile" title={t.switchLanguage}
        aria-label={`${lang.toUpperCase()} — ${t.switchLanguage}`} onClick={() => {
        setLang(next);
        void browser.storage.local.set({ language: next });
      }}>{lang.toUpperCase()}</button>
      <button className="square tactile" title={themeLabel} aria-label={themeLabel}
        onClick={() => setDark(value => !value)}><Icon name={dark ? 'sun' : 'moon'} /></button>
      <button className="square tactile" title={t.close} aria-label={t.close} onClick={close}><Icon name="close" /></button>
    </header>
    <div className="body flex flex-col gap-[14px] overflow-y-auto">
      <div className="modes grid grid-cols-2 gap-[4px]" role="group" aria-label={t.mode}>
        <button aria-pressed={global} onClick={() => setMode('global')}><Icon name="globe" />Global DNA</button>
        <button aria-pressed={!global} onClick={() => setMode('sniper')}><Icon name="target" />Sniper Mode</button>
      </div>
      <section className="grid gap-[9px]">
        <div className="line flex items-center justify-between">
          <strong>{global ? t.design : `${t.selected}: ${captures.length}`}</strong>
          {global ? <div className="flex items-center gap-[6px]">
            <small>{dna ? `${dna.scanned} ${t.nodes}` : ''}</small>
            <button className="plain" aria-label={t.refresh} title={t.refresh} disabled={!dna && !error}
              onClick={() => { setError(false); setDna(null); setRevision(n => n + 1); }}><Icon name="refresh" /></button>
          </div> : <small>{picking ? t.active : t.paused}</small>}
        </div>
        {global && dna && <Summary t={t} dna={dna} />}
        {!global && !captures.length && <p className="helper">{t.hint}</p>}
        {captures.length > 0 && <ul className="captures grid gap-[6px] overflow-y-auto" aria-label={t.items}>
          {captures.map((item, index) => <li className="flex items-center gap-[8px]" key={index}>
            <b className="tag truncate">{item.tag}</b>
            <span className="flex-1 truncate" title={item.preview}>{item.preview}</span>
            <small>{item.size}</small>
            <button className="plain" aria-label={`${t.remove} ${item.preview}`}
              onClick={() => setCaptures(list => list.filter(entry => entry !== item))}><Icon name="close" /></button>
          </li>)}
        </ul>}
      </section>
      <section className="grid gap-[8px]">
        <div className="line flex items-center justify-between">
          <strong>{t.prompt}</strong><small>Markdown · {prompt.length} {t.chars}</small>
        </div>
        <textarea ref={field} readOnly aria-label={t.prompt} spellCheck={false}
          value={error ? t.error : prompt || t.loading} />
        <button className="primary tactile" disabled={!prompt} aria-live="polite" onClick={async event => {
          if (!field.current || !event.isTrusted) return;
          try {
            await writePrompt(shadow, field.current);
            setCopy('ok');
          } catch {
            setCopy('failed');
          }
        }}>
          <Icon name={copy === 'ok' ? 'check' : 'copy'} />
          {copy === 'ok' ? t.ok : copy === 'failed' ? t.failed : t.copy}
        </button>
      </section>
      <button className="control" onClick={() => setMode(picking ? 'paused' : 'sniper')}>
        <Icon name={picking ? 'pause' : 'target'} />
        {picking ? t.stop : global ? t.start : t.resume}
        {!global && <kbd>Esc</kbd>}
      </button>
    </div>
  </aside>;
}
