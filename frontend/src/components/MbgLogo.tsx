export function MbgLogo({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mbgEmblemGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#16A34A" />
          <stop offset="100%" stopColor="#115E34" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#mbgEmblemGrad)" />
      <rect x="1" y="1" width="38" height="38" rx="11" stroke="#FFFFFF" strokeOpacity="0.18" />
      {/* Balanced nutrition bowl + scale arc */}
      <path
        d="M11 21.5C11 26.7467 15.0294 30.5 20 30.5C24.9706 30.5 29 26.7467 29 21.5H11Z"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Stylized leaf sprout */}
      <path
        d="M20 21.5V14.5C20 11.4624 22.4624 9 25.5 9H27.5V11C27.5 14.0376 25.0376 16.5 22 16.5H20"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 17.5C17.2 17.5 15 15.3 15 12.5V11H16.5C18.433 11 20 12.567 20 14.5"
        stroke="#BBF7D0"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
