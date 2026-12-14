"use client";

import { useRef } from "react";
import { motion } from "framer-motion";

export interface RadioOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

export function BenchoRadioGroup<T extends string = string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  name,
  columns = 2,
}: {
  options: readonly RadioOption<T>[];
  value: T;
  onValueChange: (val: T) => void;
  ariaLabel: string;
  name?: string;
  columns?: 1 | 2;
}) {
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (
      e.key !== "ArrowRight" &&
      e.key !== "ArrowDown" &&
      e.key !== "ArrowLeft" &&
      e.key !== "ArrowUp"
    ) {
      return;
    }
    e.preventDefault();
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    const nextIdx = (idx + dir + options.length) % options.length;
    onValueChange(options[nextIdx].value);
    btnRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      className="brg"
      role="radiogroup"
      aria-label={ariaLabel}
      data-name={name}
      data-cols={columns}
    >
      {options.map((opt, i) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            data-on={checked || undefined}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            className="brg-opt"
          >
            {checked && (
              <motion.span
                layoutId={`brg-pill-${ariaLabel}`}
                className="brg-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                aria-hidden="true"
              />
            )}
            <span className="brg-ring" aria-hidden="true">
              <motion.span
                className="brg-dot"
                initial={false}
                animate={{
                  scale: checked ? 1 : 0,
                  opacity: checked ? 1 : 0,
                }}
                transition={{ type: "spring", stiffness: 520, damping: 28 }}
              />
            </span>
            <span className="brg-copy">
              <span className="brg-label">{opt.label}</span>
              {opt.hint && <span className="brg-hint">{opt.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
