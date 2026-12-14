"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

/* ══ Context meter ════════════════════════════════════════
   A model's context window as a field of dots, one per thousand
   tokens. Each kind of content fills its own band, column by column,
   in its own strength of ink, and the empty room is a faint grid.
   Point at a chip, or at any dot, and that kind lights while the rest
   fall back, and the big number rolls to its share. Compact folds the
   conversation down: its dots go out in a ripple from the far end,
   the bands after it close up, and the count rolls down with them.

   ── EVERY DOT IS AN INDEX ───────────────────────────────
   Dot i belongs to whichever kind's running total it falls inside,
   so a dot never moves: compacting changes which kind each index
   belongs to, and the colour change is the animation. A delay that
   grows along the indices that changed makes it a ripple rather
   than a cut.

   ── THE FIGURE POPS IN ──────────────────────────────────
   The Price flow block's number pop-in, recycled: a digit that
   changes rises a hair out of a 2px blur and lands a touch past
   its mark, left to right 70ms apart — from below when the figure
   grows, from above when it shrinks. Every digit is keyed by its
   place and its value, so one that did not change never moves. */

export type MeterKind = { id: "sys" | "tools" | "files" | "chat" | "mem"; name: string; k: number };
const DEFAULT_KINDS: MeterKind[] = [
  { id: "sys", name: "Sarapan", k: 38.0 },
  { id: "tools", name: "Camilan", k: 18.0 },
  { id: "files", name: "Makan Malam", k: 42.0 },
  { id: "chat", name: "Makan Siang", k: 68.0 },
  { id: "mem", name: "Serat & Minum", k: 12.0 },
];
const CHAT_COMPACT = 30.4;
const DEFAULT_WINDOW = 200;
/* 200 dots, one per thousand: 20 across, 10 down, each an exact
   11 by 11 on a 3px gap, so every one is the same true square */
const COLS = 20;
const ROWS = 10;
const DOT_W = 11;
const DOT_H = 11;
const GAP = 3;
export type MeterStyle = "Field" | "Bar";

const fmt = (k: number, unit: string) =>
  unit === "kkal" ? `${Math.round(k).toLocaleString("id-ID")}` : `${k.toFixed(1)}${unit}`;

function Roll({ text, up }: { text: string; up: boolean }) {
  const chars = text.split("");
  /* places counted from the right, so a new leading digit does not
     shift the keys of the ones already there */
  return (
    <span className="ctx-roll" aria-hidden="true">
      {chars.map((c, i) => {
        const place = chars.length - 1 - i;
        if (!/[0-9]/.test(c)) return <span key={`s${place}`} className="ctx-sym">{c}</span>;
        return (
          <span key={`p${place}`} className="ctx-wheel">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={c}
                className="ctx-digit"
                initial={{ y: up ? "0.18em" : "-0.18em", opacity: 0, filter: "blur(2px)" }}
                animate={{ y: "0em", opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.16 } }}
                transition={{ duration: 0.5, ease: [0.34, 1.45, 0.64, 1], delay: i * 0.07 }}
              >
                {c}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

/* biggest first, as it stands before compacting: the order of the
   field, the bar and the chips alike. Fixed, so Compact shrinks the
   chat in place rather than reshuffling the bands */
/* the bar's corners: OUTER at its two ends, INNER where pieces meet */
const OUTER = 6;
const INNER = 2;
const corners = (first: boolean, last: boolean) => ({
  borderTopLeftRadius: first ? OUTER : INNER,
  borderBottomLeftRadius: first ? OUTER : INNER,
  borderTopRightRadius: last ? OUTER : INNER,
  borderBottomRightRadius: last ? OUTER : INNER,
});

export function ContextMeter({
  /* a field of dots, or one stacked bar */
  style = "Bar",
  /* the five hues, or strengths of the ink */
  colour = "Colour",
  title = "Anggaran Kalori",
  kinds = DEFAULT_KINDS,
  total = DEFAULT_WINDOW,
  unit = "K",
  actionLabel = "Ringkas",
  undoLabel = "Pulihkan",
  hideAction = false,
}: {
  style?: MeterStyle;
  colour?: "Colour" | "Mono";
  title?: string;
  kinds?: MeterKind[];
  total?: number;
  unit?: string;
  actionLabel?: string;
  undoLabel?: string;
  hideAction?: boolean;
} = {}) {
  const [compact, setCompact] = useState(false);
  const [hot, setHot] = useState<string | null>(null);

  const safeTotal = Math.max(1, total);
  const ORDER = useMemo(
    () => kinds.map((_, i) => i).sort((a, b) => kinds[b].k - kinds[a].k),
    [kinds],
  );

  const sizes = useMemo(
    () => kinds.map((c) => (c.id === "chat" && compact ? Math.min(c.k * 0.55, Math.max(1, c.k - CHAT_COMPACT * 0.4)) : c.k)),
    [kinds, compact],
  );
  const used = sizes.reduce((a, b) => a + b, 0);

  const { owner, was, delay } = useMemo(() => {
    const scaleTo200 = 200 / safeTotal;
    const ownersFor = (arr: number[]) => {
      const out: (number | null)[] = [];
      ORDER.forEach((ci) => {
        const count = Math.round(arr[ci] * scaleTo200);
        for (let j = 0; j < count && out.length < 200; j++) out.push(ci);
      });
      while (out.length < 200) out.push(null);
      return out;
    };
    const o0 = ownersFor(kinds.map((c) => c.k));
    const o1 = ownersFor(kinds.map((c) => (c.id === "chat" ? Math.min(c.k * 0.55, Math.max(1, c.k - CHAT_COMPACT * 0.4)) : c.k)));
    const first = o0.findIndex((o, i) => o !== o1[i]);
    const last = o0.reduce<number>((l, o, i) => (o !== o1[i] ? i : l), first);
    const dly = o0.map((o, i) => (o !== o1[i] ? 1 + Math.round(((i - first) / (last - first || 1)) * 220) : 0));
    return {
      owner: compact ? o1 : o0,
      was: compact ? o0 : o1,
      delay: dly,
    };
  }, [kinds, ORDER, safeTotal, compact]);

  /* the swap only plays once Compact has been pressed: on first paint
     there is nothing to swap from */
  const [moved, setMoved] = useState(false);
  /* the big number rolls toward whatever it is showing */
  const hotKind = hot ? kinds.findIndex((c) => c.id === hot) : -1;
  const target = hotKind >= 0 ? sizes[hotKind] : used;
  /* which way the wheels turn: up for more, down for less */
  const last = useRef(target);
  const up = useRef(true);
  if (target !== last.current) { up.current = target > last.current; last.current = target; }

  const displayText = fmt(target, unit);
  const totalText = unit === "kkal" ? `dari ${Math.round(safeTotal).toLocaleString("id-ID")} kkal` : `dari ${safeTotal}${unit}`;

  return (
    <div
      className="ctx"
      data-hot={hot || undefined}
      data-mono={colour === "Mono" || undefined}
      onPointerLeave={() => setHot(null)}
    >
      {/* only what reads at a glance: the name, and the one action */}
      <div className="ctx-head">
        <span className="ctx-title">{title}</span>
        {!hideAction && (
          <button
            type="button"
            className="ctx-act"
            data-quiet={compact || undefined}
            title={
              compact
                ? "Mode simulasi aktif. Klik untuk kembali ke data normal."
                : "Klik untuk simulasi penghematan porsi kalori harian."
            }
            onClick={() => { setMoved(true); setCompact((v) => !v); }}
          >
            {compact ? undoLabel : actionLabel}
          </button>
        )}
      </div>
      <div className="ctx-figure" aria-live="polite">
        <span className="ctx-num">
          <span className="ctx-sr">{displayText}</span>
          <Roll text={displayText} up={up.current} />
        </span>
        <span className="ctx-of">{hotKind >= 0 ? kinds[hotKind].name : totalText}</span>
      </div>
      {style === "Bar" ? (
        <div
          className="ctx-bar"
          aria-hidden="true"
          data-wave={moved ? (compact ? "a" : "b") : undefined}
          onPointerLeave={() => setHot(null)}
        >
          {ORDER.map((ci, n) => {
            const c = kinds[ci];
            return (
              <i
                key={c.id}
                className="ctx-seg"
                data-kind={c.id}
                data-dim={hot !== null && c.id !== hot || undefined}
                style={{
                  flexGrow: Math.max(0.5, sizes[ci]),
                  ...corners(n === 0, false),
                  "--ctx-wave": `${n * 55}ms`,
                  "--ctx-give": c.id === "chat" ? 0.78 : 0.93,
                } as React.CSSProperties}
                onPointerEnter={() => setHot(c.id)}
              />
            );
          })}
          <i
            className="ctx-seg ctx-seg-room"
            style={{ flexGrow: Math.max(0, safeTotal - used), ...corners(false, true) }}
            data-dim={hot !== null || undefined}
            onPointerEnter={() => setHot(null)}
          />
        </div>
      ) : (
        <div
          className="ctx-grid"
          data-wave={moved ? (compact ? "a" : "b") : undefined}
          style={{
            gridTemplateRows: `repeat(${ROWS}, ${DOT_H}px)`,
            gridTemplateColumns: `repeat(${COLS}, ${DOT_W}px)`,
            gap: GAP,
          }}
          aria-hidden="true"
          onPointerLeave={() => setHot(null)}
        >
          {owner.map((o, i) => (
            <i
              key={moved && delay[i] ? `${i}${compact ? "+" : "-"}` : i}
              className="ctx-dot"
              data-kind={o === null ? undefined : kinds[o].id}
              data-swap={moved && delay[i] ? (o === null ? "drain" : "fill") : undefined}
              data-dim={hot !== null && (o === null || kinds[o].id !== hot) || undefined}
              style={delay[i] ? ({
                transitionDelay: `${delay[i]}ms`,
                animationDelay: `${delay[i]}ms`,
                "--was": was[i] === null ? "var(--ctx-empty)" : `var(--k-${kinds[was[i]!].id})`,
                "--now": o === null ? "var(--ctx-empty)" : `var(--k-${kinds[o].id})`,
              } as React.CSSProperties) : undefined}
              onPointerEnter={() => setHot(o === null ? null : kinds[o].id)}
            />
          ))}
        </div>
      )}
      <div className="ctx-chips" onPointerLeave={() => setHot(null)}>
        {ORDER.map((ci) => kinds[ci]).map((c) => (
          <button
            key={c.id}
            type="button"
            className="ctx-chip"
            data-on={hot === c.id || undefined}
            onPointerEnter={() => setHot(c.id)}
            onFocus={() => setHot(c.id)}
            onBlur={() => setHot(null)}
          >
            <i className="ctx-swatch" data-kind={c.id} />
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
