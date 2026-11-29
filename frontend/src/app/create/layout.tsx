import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Create a Practice Room",
  description:
    "Configure a structured Group Discussion practice room with 2 to 10 seats, a custom or bank topic, timer, and AI participants.",
};

export default function CreateLayout({ children }: { children: ReactNode }) {
  return children;
}

