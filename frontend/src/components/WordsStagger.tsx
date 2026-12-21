"use client";

import React from "react";
import { motion, useReducedMotion, type Variants } from "framer-motion";

interface WordsStaggerProps {
  children: string;
  className?: string;
  as?: "h1" | "h2" | "h3" | "p" | "div" | "span";
  active?: boolean;
  delay?: number;
  stagger?: number;
  speed?: number;
  accentWords?: ReadonlyArray<string>;
  accentClassName?: string;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function WordsStagger({
  children,
  className = "",
  as = "p",
  active = true,
  delay = 0,
  stagger = 0.04,
  speed = 0.45,
  accentWords,
  accentClassName = "text-[#15803D]",
}: WordsStaggerProps) {
  const prefersReduced = useReducedMotion();
  const words = children.trim().split(/\s+/);
  const accentSet = accentWords ? new Set(accentWords) : null;

  const containerVariants: Variants = {
    hidden: {},
    visible: {
      transition: {
        delayChildren: delay,
        staggerChildren: stagger,
      },
    },
  };

  const wordVariants: Variants = {
    hidden: {
      opacity: 0,
      y: 10,
      filter: "blur(6px)",
    },
    visible: {
      opacity: 1,
      y: 0,
      filter: "blur(0px)",
      transition: {
        duration: speed,
        ease: EASE,
      },
    },
  };

  if (prefersReduced) {
    const Tag = as;
    return (
      <Tag className={className}>
        {words.map((word, idx) => {
          const isAccent = accentSet?.has(word) ?? false;
          return (
            <span key={`${idx}-${word}`} className={isAccent ? accentClassName : undefined}>
              {word}
              {idx < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </Tag>
    );
  }

  const MotionTag = motion[as];

  return (
    <MotionTag
      className={className}
      variants={containerVariants}
      initial="hidden"
      animate={active ? "visible" : "hidden"}
      aria-label={children}
    >
      {words.map((word, idx) => {
        const isAccent = accentSet?.has(word) ?? false;
        return (
          <motion.span
            key={`${idx}-${word}`}
            variants={wordVariants}
            className={`inline-block will-change-[transform,opacity,filter] ${
              isAccent ? accentClassName : ""
            }`}
            aria-hidden="true"
          >
            {word}
            {idx < words.length - 1 ? "\u00A0" : ""}
          </motion.span>
        );
      })}
    </MotionTag>
  );
}
