import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Send, Tv, X } from 'lucide-react';
import { CHROME } from '../page/chrome';
import type { Lang } from '../lib/format';
import QrCode, { downloadQr } from './QrCode';

const TONES = {
  goal: {
    card: 'bg-surface border border-primary/30 text-text',
    muted: 'text-text-muted',
    button: 'border border-primary/30 text-primary-light hover:bg-primary/10',
  },
  studio: {
    card: 'glass-strong text-st-fg',
    muted: 'text-st-muted',
    button: 'border border-st-line/20 text-st-fg hover:bg-st-fill/10',
  },
} as const;

/** Link, QR code and TV mode of one goal page. */
export default function ShareDialog({
  url,
  tvUrl,
  name,
  slug,
  lang,
  tone,
  onClose,
}: {
  url: string;
  tvUrl: string;
  name: string;
  slug: string;
  lang: Lang;
  tone: keyof typeof TONES;
  onClose: () => void;
}) {
  const t = CHROME[lang];
  const c = TONES[tone];
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => ref.current?.showModal(), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt(t.copyLink, url); // clipboard needs https
    }
  };
  const button = `flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${c.button}`;

  return (
    <dialog
      ref={ref}
      data-capture-skip=""
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto bg-transparent p-4 max-w-sm w-full backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      aria-label={t.share}
    >
      <div className={`rounded-3xl p-5 space-y-4 text-center ${c.card}`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold truncate">{name}</h2>
          <button type="button" onClick={() => ref.current?.close()} className={`p-2 -m-2 ${c.muted}`} aria-label={t.close}>
            <X size={18} />
          </button>
        </div>
        <QrCode text={url} className="w-52 h-52 mx-auto" />
        <p className={`text-xs ${c.muted}`}>{t.shareHint}</p>
        <p className={`text-xs break-all ${c.muted}`} dir="ltr">
          {url}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={button} onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? t.copied : t.copyLink}
          </button>
          <button type="button" className={button} onClick={() => downloadQr(url, slug)}>
            <Download size={16} />
            {t.downloadQr}
          </button>
          {'share' in navigator && (
            <button type="button" className={button} onClick={() => navigator.share({ title: name, url }).catch(() => undefined)}>
              <Send size={16} />
              {t.send}
            </button>
          )}
          <a className={`${button} col-span-2`} href={tvUrl} target={tone === 'studio' ? '_blank' : undefined} rel="noreferrer">
            <Tv size={16} />
            {t.tv}
          </a>
        </div>
      </div>
    </dialog>
  );
}
