"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

export function AppNavigationLink({ onNavigate, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        if (
          document.querySelector("form[data-unsaved-changes]") &&
          !window.confirm("Discard your unsaved branch changes?")
        ) {
          event.preventDefault();
          return;
        }
        onNavigate?.(event);
      }}
    />
  );
}
