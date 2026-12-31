import { useEffect, useState } from 'react';
import { downloadFile } from '../lib/csv';

/** Quiet zone around the code, in modules (the standard asks for 4). */
const MARGIN = 4;

async function qrModules(text: string): Promise<boolean[][]> {
  const { default: qrcode } = await import('qrcode-generator');
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, col) => qr.isDark(row, col)));
}

/** Always dark on white, whatever the page colours: some scanners fail on inverted codes. */
export default function QrCode({ text, className = '' }: { text: string; className?: string }) {
  const [modules, setModules] = useState<boolean[][] | null>(null);
  useEffect(() => {
    let current = true;
    qrModules(text).then((m) => current && setModules(m));
    return () => {
      current = false;
    };
  }, [text]);
  const size = (modules?.length ?? 25) + MARGIN * 2;
  const path = modules?.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + MARGIN} ${y + MARGIN}h1v1h-1z` : ''))).join('');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={`bg-white rounded-xl ${className}`} shapeRendering="crispEdges" role="img" aria-label="QR">
      {path && <path d={path} fill="#000" />}
    </svg>
  );
}

/** Saves the code as a PNG large enough for print. */
export async function downloadQr(text: string, name: string) {
  const modules = await qrModules(text);
  const scale = Math.ceil(1200 / (modules.length + MARGIN * 2));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (modules.length + MARGIN * 2) * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  modules.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect((x + MARGIN) * scale, (y + MARGIN) * scale, scale, scale)));
  canvas.toBlob((blob) => blob && downloadFile(`${name}-qr.png`, blob, 'image/png'));
}
