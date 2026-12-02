"use client";

import Link from "next/link";
import { LinkProvider } from "@astryxdesign/core/Link";
import type { ReactNode } from "react";

export default function Providers({ children }: { children: ReactNode }) {
  return <LinkProvider component={Link}>{children}</LinkProvider>;
}
