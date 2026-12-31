import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface LegacyDatePickerProps {
  value?: string; // yyyy-mm-dd
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  name?: string;
  className?: string;
  minYear?: number;
  maxYear?: number;
  showEmpty?: boolean;
  label?: string;
  invalid?: boolean;
  describedBy?: string;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function daysInMonth(year: number, month0: number) {
  return new Date(year, month0 + 1, 0).getDate();
}

function parseIso(v?: string) {
  if (!v) return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { y: +m[1], m: +m[2], d: +m[3] };
}

function toIso(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function LegacyDatePicker({
  value,
  onChange,
  name,
  className = "",
  minYear,
  maxYear,
  showEmpty = false,
  label,
  invalid,
  describedBy,
}: LegacyDatePickerProps) {
  const today = new Date();
  const parsed = parseIso(value);
  const initY = parsed?.y ?? today.getFullYear();
  const initM = parsed?.m ?? today.getMonth() + 1;
  const initD = parsed?.d ?? today.getDate();

  const [y, setY] = useState(initY);
  const [m, setM] = useState(initM);
  const [d, setD] = useState(initD);
  const [open, setOpen] = useState(false);
  const [calY, setCalY] = useState(initY);
  const [calM, setCalM] = useState(initM);
  const wrapRef = useRef<HTMLDivElement>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const p = parseIso(value);
    if (p) {
      setY(p.y);
      setM(p.m);
      setD(p.d);
      setCalY(p.y);
      setCalM(p.m);
    }
  }, [value]);

  const years = useMemo(() => {
    const now = new Date().getFullYear();
    const lo = minYear ?? now - 5;
    const hi = maxYear ?? now + 10;
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  }, [minYear, maxYear]);

  const curParsed = parseIso(value);
  const curY = curParsed?.y ?? y;
  const curM = curParsed?.m ?? m;
  const curD = curParsed?.d ?? d;
  const empty = showEmpty && !curParsed;

  const emit = (ny: number, nm: number, nd: number) => {
    const maxD = daysInMonth(ny, nm - 1);
    const safeD = Math.min(nd, maxD);
    setY(ny);
    setM(nm);
    setD(safeD);
    setCalY(ny);
    setCalM(nm);
    const iso = toIso(ny, nm, safeD);
    if (inputRef.current) {
      inputRef.current.value = iso;
    }
    if (onChange) {
      const ev = {
        target: { value: iso, name: name || "" },
        currentTarget: { value: iso, name: name || "" },
        bubbles: true,
      } as unknown as ChangeEvent<HTMLInputElement>;
      onChange(ev);
    }
  };

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        wrapRef.current && !wrapRef.current.contains(t) &&
        (!calRef.current || !calRef.current.contains(t))
      ) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);


  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const CAL_W = 230;
  const CAL_H = 220;
  const placeCal = () => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = r.left;
    let top = r.bottom + 4;
    if (left + CAL_W > window.innerWidth - 8) left = Math.max(8, window.innerWidth - CAL_W - 8);
    if (top + CAL_H > window.innerHeight - 8) top = Math.max(8, r.top - CAL_H - 4);
    setPos({ top, left });
  };

  useEffect(() => {
    if (!open) return;
    placeCal();
    const h = () => placeCal();
    window.addEventListener("scroll", h, true);
    window.addEventListener("resize", h);
    return () => {
      window.removeEventListener("scroll", h, true);
      window.removeEventListener("resize", h);
    };
  }, [open]);

  const openCal = () => {
    setCalY(curY);
    setCalM(curM);
    placeCal();
    setOpen(true);
  };
  const shiftMonth = (delta: number) => {
    let nm = calM + delta;
    let ny = calY;
    if (nm < 1) { nm = 12; ny -= 1; }
    if (nm > 12) { nm = 1; ny += 1; }
    setCalM(nm); setCalY(ny);
  };

  const firstDow = new Date(calY, calM - 1, 1).getDay();
  const totalDays = daysInMonth(calY, calM - 1);
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let i = 1; i <= totalDays; i++) cells.push(i);
  while (cells.length % 7 !== 0) cells.push(null);

  const selectDay = (day: number) => {
    emit(calY, calM, day);
    setOpen(false);
  };

  const selCls =
    "border border-gray-400 bg-white px-1 py-0 text-[12px] leading-none h-[26px] sm:h-[22px] box-border shrink-0";

  return (
    <div ref={wrapRef} className={`relative inline-flex flex-wrap items-center gap-1 max-w-full ${className}`}>
      <input ref={inputRef} type="hidden" name={name} value={empty ? "" : toIso(curY, curM, curD)} readOnly />
      <select className={`${selCls} w-[56px]`} aria-label={label && `${label} month`} aria-invalid={invalid} aria-describedby={describedBy} value={empty ? "" : curM} onChange={(e) => emit(curY, +e.target.value, curD)}>
        {showEmpty && <option value="" disabled>Month</option>}
        {MONTHS.map((mo, i) => (
          <option key={mo} value={i + 1}>{mo}</option>
        ))}
      </select>
      <select className={`${selCls} w-[48px]`} aria-label={label && `${label} day`} aria-invalid={invalid} aria-describedby={describedBy} value={empty ? "" : curD} onChange={(e) => emit(curY, curM, +e.target.value)}>
        {showEmpty && <option value="" disabled>Day</option>}
        {Array.from({ length: daysInMonth(curY, curM - 1) }, (_, i) => i + 1).map((dd) => (
          <option key={dd} value={dd}>{dd}</option>
        ))}
      </select>
      <select className={`${selCls} w-[68px]`} aria-label={label && `${label} year`} aria-invalid={invalid} aria-describedby={describedBy} value={empty ? "" : curY} onChange={(e) => emit(+e.target.value, curM, curD)}>
        {showEmpty && <option value="" disabled>Year</option>}
        {years.map((yy) => (
          <option key={yy} value={yy}>{yy}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openCal())}
        className="border border-gray-400 bg-white h-[26px] w-[26px] sm:h-[22px] sm:w-[22px] shrink-0 flex items-center justify-center text-[12px]"
        aria-label={label ? `Open ${label.toLowerCase()} calendar` : "Open calendar"}
      >
        📅
      </button>

      {open && createPortal(
        <div
          ref={calRef}
          style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 9999 }}
          className="bg-white border border-gray-400 shadow-lg p-1 text-[12px] select-none"
        >
          <div className="flex items-center justify-between px-1 py-0.5">
            <button type="button" onClick={() => shiftMonth(-1)} className="px-1">◀</button>
            <div className="font-semibold">{MONTHS[calM - 1]} {calY}</div>
            <button type="button" onClick={() => shiftMonth(1)} className="px-1">▶</button>
          </div>
          <table className="border-collapse">
            <thead>
              <tr>
                {WEEKDAYS.map((w, i) => (
                  <th key={i} className="w-6 h-5 font-semibold text-center">{w}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: cells.length / 7 }, (_, r) => (
                <tr key={r}>
                  {cells.slice(r * 7, r * 7 + 7).map((c, i) => {
                    const isSel = !empty && c === curD && calM === curM && calY === curY;
                    return (
                      <td key={i} className="p-0 text-center">
                        {c ? (
                          <button
                            type="button"
                            onClick={() => selectDay(c)}
                            className={`w-6 h-5 hover:bg-gray-200 ${isSel ? "border border-gray-600 bg-gray-100" : ""}`}
                          >
                            {c}
                          </button>
                        ) : (
                          <span className="inline-block w-6 h-5" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
        document.body
      )}
    </div>
  );
}

export default LegacyDatePicker;
