"use client";

import React from "react";

interface MarqueeProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  duration?: number;
  reverse?: boolean;
  pauseOnHover?: boolean;
  fadeEdges?: boolean;
  repeat?: number;
}

export function Marquee({
  children,
  className = "",
  duration = 40,
  reverse = false,
  pauseOnHover = true,
  fadeEdges = true,
  repeat = 2,
  style,
  ...props
}: MarqueeProps) {
  const trackStyle = {
    "--marquee-duration": `${duration}s`,
    animationDirection: reverse ? "reverse" : "normal",
  } as React.CSSProperties;

  const maskStyle: React.CSSProperties = fadeEdges
    ? {
        WebkitMaskImage:
          "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
        maskImage:
          "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
      }
    : {};

  return (
    <div
      className={`group relative w-full overflow-hidden ${className}`}
      style={{ ...maskStyle, ...style }}
      {...props}
    >
      <div
        className={`mbg-spell-marquee flex w-max shrink-0 items-center ${
          pauseOnHover ? "group-hover:[animation-play-state:paused]" : ""
        }`}
        style={trackStyle}
      >
        {Array.from({ length: repeat }).map((_, idx) => (
          <div
            key={idx}
            className="flex shrink-0 items-center"
            aria-hidden={idx > 0 || undefined}
          >
            {children}
          </div>
        ))}
      </div>
    </div>
  );
}
