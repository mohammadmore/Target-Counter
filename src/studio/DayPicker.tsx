import { useState } from 'react';
import { X } from 'lucide-react';
import { fromJalali, jalaliMonthLength, JALALI_MONTHS, localDay, toJalali } from '../lib/calendar';
import { formatNumber } from '../lib/format';

const plain = (n: number) => formatNumber(n, 'fa', { useGrouping: false });

/** Solar Hijri date as three selects. Value is "YYYY-MM-DD" (Gregorian) or "". */
export default function DayPicker({ value, onChange, label }: { value: string; onChange: (day: string) => void; label: string }) {
  const today = toJalali(localDay());
  // Parts chosen so far while the date is still incomplete.
  const [partial, setPartial] = useState<{ y?: number; m?: number; d?: number }>({});
  const shown = value ? toJalali(value) : partial;

  const set = (part: { y?: number; m?: number; d?: number }) => {
    const next = { ...shown, ...part };
    if (next.y && next.m && next.d) {
      const d = Math.min(next.d, jalaliMonthLength(next.y, next.m));
      onChange(fromJalali({ y: next.y, m: next.m, d }));
      setPartial({});
    } else setPartial(next);
  };
  const years = Array.from({ length: 9 }, (_, i) => today.y - 3 + i);
  if (shown.y && !years.includes(shown.y)) years.unshift(shown.y);
  const days = shown.y && shown.m ? jalaliMonthLength(shown.y, shown.m) : 31;
  const select = 'studio-field rounded-xl px-2 py-2 text-sm min-w-0';

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <select className={select} value={shown.d ?? ''} onChange={(e) => set({ d: Number(e.target.value) })} aria-label={`${label}: روز`}>
        <option value="" disabled>
          روز
        </option>
        {Array.from({ length: days }, (_, i) => (
          <option key={i} value={i + 1}>
            {plain(i + 1)}
          </option>
        ))}
      </select>
      <select className={`${select} flex-1`} value={shown.m ?? ''} onChange={(e) => set({ m: Number(e.target.value) })} aria-label={`${label}: ماه`}>
        <option value="" disabled>
          ماه
        </option>
        {JALALI_MONTHS.map((name, i) => (
          <option key={name} value={i + 1}>
            {name}
          </option>
        ))}
      </select>
      <select className={select} value={shown.y ?? ''} onChange={(e) => set({ y: Number(e.target.value) })} aria-label={`${label}: سال`}>
        <option value="" disabled>
          سال
        </option>
        {years.map((y) => (
          <option key={y} value={y}>
            {plain(y)}
          </option>
        ))}
      </select>
      {value && (
        <button type="button" onClick={() => onChange('')} className="p-2 rounded-lg text-st-muted hover:text-st-danger" aria-label={`پاک کردن ${label}`}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}
