"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useSocialState } from "@/components/use-social-state";

const DemoContext = createContext<ReturnType<typeof useSocialState> | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const value = useSocialState();
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error("useDemo must be used within DemoProvider.");
  return context;
}
