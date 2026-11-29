import localFont from "next/font/local";

export const displayFont = localFont({
  src: [
    {
      path: "./fonts/Gelasio-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "./fonts/Gelasio-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "./fonts/Gelasio-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-display",
  display: "swap",
  fallback: ["Georgia", "Cambria", "Times New Roman", "Times", "serif"],
});

