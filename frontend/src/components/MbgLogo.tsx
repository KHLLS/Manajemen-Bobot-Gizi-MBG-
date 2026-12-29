export type MbgLogoProps = {
  size?: number;
  variant?: "mark" | "seal";
  className?: string;
  decorative?: boolean;
};

/**
 * Monogram Neraca M: clean, classic architectural emblem for MBG.
 * Twin upright pillars (energy intake & expenditure), a precision horizon base
 * (deterministic calculation), and a single emerald fulcrum beneath the "M" valley.
 */
export function MbgLogo({
  size = 28,
  variant = "mark",
  className = "",
  decorative = true,
}: MbgLogoProps) {
  const isSeal = variant === "seal";
  const fg = isSeal ? "#FFFFFF" : "#112219";
  const accent = isSeal ? "#4ADE80" : "#15803D";

  const paths = (
    <>
      {/* Monogram arsitektural "M": dua pilar tegak (asupan vs kebutuhan energi) */}
      <path
        d="M 4.5 5.5 H 7.5 L 16 15.6 L 24.5 5.5 H 27.5 V 21 H 24.5 V 9.2 L 16 19.3 L 7.5 9.2 V 21 H 4.5 Z"
        fill={fg}
      />
      {/* Garis horizon neraca: presisi perhitungan deterministik */}
      <rect x="4.5" y="24.4" width="23" height="2.1" fill={fg} />
      {/* Titik tumpu ekuilibrium: poros keseimbangan bobot ideal */}
      <path d="M 16 20.9 L 18.9 24.4 H 13.1 Z" fill={accent} />
    </>
  );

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
      {isSeal ? (
        <>
          <rect width="32" height="32" rx="7" fill="#112219" />
          <g transform="translate(3.2 3.2) scale(0.8)">{paths}</g>
        </>
      ) : (
        paths
      )}
    </svg>
  );
}
