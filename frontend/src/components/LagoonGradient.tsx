"use client";

/**
 * Lagoon Gradient motion backdrop adapted to MBG's pastel sage-mint palette
 * (#EEF6F0 base + softly drifting mint, sage, and luminous white pools).
 */
export function LagoonGradient({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#EEF6F0] ${className}`}
    >
      <style href="mbg-lagoon-gradient" precedence="default">{`
        @keyframes mbgLagoonA {
          0%, 100% { transform: translate3d(-4%, -6%, 0) scale(1); }
          50% { transform: translate3d(8%, 6%, 0) scale(1.12); }
        }
        @keyframes mbgLagoonB {
          0%, 100% { transform: translate3d(6%, 4%, 0) scale(1.06); }
          50% { transform: translate3d(-7%, -5%, 0) scale(0.96); }
        }
        @keyframes mbgLagoonC {
          0%, 100% { transform: translate3d(0%, 8%, 0) scale(1); }
          50% { transform: translate3d(-5%, -8%, 0) scale(1.10); }
        }
        .mbg-lagoon-orb {
          position: absolute;
          border-radius: 9999px;
          filter: blur(72px);
          will-change: transform;
        }
        .mbg-lagoon-a { animation: mbgLagoonA 18s ease-in-out infinite; }
        .mbg-lagoon-b { animation: mbgLagoonB 22s ease-in-out infinite; }
        .mbg-lagoon-c { animation: mbgLagoonC 20s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .mbg-lagoon-a, .mbg-lagoon-b, .mbg-lagoon-c {
            animation: none !important;
          }
        }
      `}</style>

      <div
        className="mbg-lagoon-orb mbg-lagoon-a -top-[18%] -left-[12%] w-[62%] h-[68%]"
        style={{
          background:
            "radial-gradient(closest-side, rgba(110, 184, 141, 0.42), rgba(167, 220, 192, 0.20) 58%, transparent 100%)",
        }}
      />
      <div
        className="mbg-lagoon-orb mbg-lagoon-b top-[16%] -right-[14%] w-[58%] h-[72%]"
        style={{
          background:
            "radial-gradient(closest-side, rgba(134, 214, 174, 0.36), rgba(209, 240, 222, 0.22) 55%, transparent 100%)",
        }}
      />
      <div
        className="mbg-lagoon-orb mbg-lagoon-c -bottom-[20%] left-[22%] w-[60%] h-[62%]"
        style={{
          background:
            "radial-gradient(closest-side, rgba(255, 255, 255, 0.88), rgba(238, 246, 240, 0.45) 60%, transparent 100%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 42%, rgba(255,255,255,0.45) 0%, rgba(238,246,240,0.08) 100%)",
        }}
      />
    </div>
  );
}
