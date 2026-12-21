"use client";

import { useMemo } from "react";
import katex from "katex";

interface MathTexProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export function MathTex({ latex, displayMode = false, className = "" }: MathTexProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      return latex;
    }
  }, [latex, displayMode]);

  return (
    <span
      translate="no"
      className={`notranslate ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
