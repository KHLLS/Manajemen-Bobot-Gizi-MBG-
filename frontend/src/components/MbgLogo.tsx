"use client";

import { useId } from "react";

export type MbgLogoProps = {
  size?: number;
  className?: string;
  decorative?: boolean;
};

/**
 * Tunas Neraca MBG: custom geometric brand mark uniting a forest seal,
 * a balanced portion bowl/scale arc, twin symmetrical leaves forming an "M",
 * and a mint equilibrium point representing ideal weight balance & 3 macros.
 */
export function MbgLogo({ size = 32, className = "", decorative = true }: MbgLogoProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `mbg-logo-grad-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Logo MBG"}
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16803C" />
          <stop offset="100%" stopColor="#0F3D24" />
        </linearGradient>
      </defs>

      {/* Lingkaran segel hutan */}
      <rect x="1" y="1" width="30" height="30" rx="15" fill={`url(#${gradId})`} />
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="14.5"
        stroke="#FFFFFF"
        strokeOpacity="0.18"
      />

      {/* Titik inti ekuilibrium (poros bobot ideal & pilar ke-3 makronutrien) */}
      <circle cx="16" cy="8" r="1.95" fill="#86EFAC" />

      {/* Dua daun simetris membentuk siluet monogram "M" */}
      <path
        d="M 14.9 16.2 C 14.9 11.4 12.1 8.6 8.1 8.7 C 8.2 13.0 10.9 16.2 14.9 16.2 Z"
        fill="#FFFFFF"
      />
      <path
        d="M 17.1 16.2 C 17.1 11.4 19.9 8.6 23.9 8.7 C 23.8 13.0 21.1 16.2 17.1 16.2 Z"
        fill="#FFFFFF"
      />

      {/* Mangkuk porsi terukur sekaligus lengan neraca yang stabil */}
      <path
        d="M 8.7 19.2 A 7.3 5.6 0 0 0 23.3 19.2"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
