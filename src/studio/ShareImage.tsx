import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Loader2, Wand2 } from 'lucide-react';
import { api, messageFor } from '../lib/api';
import { dirOf, fillTemplate, formatNumber } from '../lib/format';
import type { GoalConfig } from '../goal/types';
import { assetUrl, logoFor, themeStyle } from '../goal/theme';
import { buttonClass, UploadField } from './ui';

/** Picture for shared links: uploaded, or drawn from the page's own colours, logo and title. */
export default function ShareImage({ config, target, token, onChange }: { config: GoalConfig; target: number; token: string; onChange: (url: string) => void }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');

  const lang = config.defaultLang;
  const mode = config.theme.mode === 'light' ? 'light' : 'dark';
  const texts = config.texts[lang];
  // Only values that don't change every day: the picture is not redrawn when the score is.
  const fill = (s: string) => fillTemplate(s, { target: formatNumber(target, lang), unit: texts.unit });
  const steady = (s: string) => !/\{(score|remaining|percent)\}/.test(s);
  const logo = logoFor(config, mode);

  const draw = async () => {
    flushSync(() => setDrawing(true));
    setError('');
    try {
      const { toBlob } = await import('html-to-image');
      await document.fonts.ready;
      const blob = await toBlob(cardRef.current!, { width: 1200, height: 630, pixelRatio: 1 });
      if (!blob) throw new Error('empty picture');
      const { url } = await api.upload(token, 'image', new File([blob], 'share.png', { type: 'image/png' }));
      onChange(url);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setDrawing(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass.ghost} onClick={draw} disabled={drawing}>
          {drawing ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
          ساخت خودکار از روی طراحی
        </button>
        <UploadField token={token} kind="image" accept="image/png,image/jpeg,image/webp" label="آپلود تصویر" value={config.shareImage} onChange={onChange} />
      </div>
      {config.shareImage && <img src={assetUrl(config.shareImage)} alt="تصویر پیش‌نمایش لینک" className="w-full max-w-sm aspect-[1200/630] object-cover rounded-xl border border-st-line/15" />}
      {error && <p className="text-xs text-st-danger">{error}</p>}
      {drawing && (
        <div className="fixed -left-[9999px] top-0" aria-hidden>
          <div ref={cardRef} dir={dirOf(lang)} style={{ ...themeStyle(config, mode), width: 1200, height: 630 }} className="relative bg-bg text-text font-goal flex flex-col items-center justify-center gap-8 text-center px-20">
            <div className="absolute inset-0 bg-glow" style={{ animation: 'none' }} />
            <div className="absolute inset-6 rounded-[32px] border-2 border-primary/40" />
            {logo && <img src={assetUrl(logo)} alt="" className="relative max-h-28 max-w-[420px] object-contain" />}
            <div className="relative text-[76px] leading-tight font-extrabold text-primary-light line-clamp-2">{(steady(texts.title) && fill(texts.title)) || config.name}</div>
            {texts.subtitle && steady(texts.subtitle) && <div className="relative text-[36px] text-text-muted line-clamp-2">{fill(texts.subtitle)}</div>}
            <div className="relative w-[720px] h-6 rounded-full bg-track overflow-hidden">
              <div className="h-full w-2/3 rounded-full bg-primary ms-0" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
