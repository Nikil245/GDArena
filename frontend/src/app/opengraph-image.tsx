import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt =
  "GDArena — Practise group discussions with an AI panel, anytime.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const fontData = await readFile(
    path.join(process.cwd(), "src", "app", "fonts", "Gelasio-Bold-OG.ttf")
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F6F4EF",
          color: "#12161C",
          padding: "64px 72px",
          borderTop: "10px solid #1E40AF",
        }}
      >
        {/* Top brand lockup with geometric round-table mark */}
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            width="64"
            height="64"
          >
            <rect x="0" y="0" width="64" height="64" rx="14" fill="#1E40AF" />
            <circle cx="32" cy="32" r="11" fill="#F6F4EF" />
            <circle cx="32" cy="10.5" r="4.2" fill="#F6F4EF" />
            <circle cx="50.62" cy="21.25" r="4.2" fill="#F6F4EF" />
            <circle cx="50.62" cy="42.75" r="4.2" fill="#F6F4EF" />
            <circle cx="32" cy="53.5" r="4.2" fill="#F6F4EF" />
            <circle cx="13.38" cy="42.75" r="4.2" fill="#F6F4EF" />
            <circle cx="13.38" cy="21.25" r="4.2" fill="#F6F4EF" />
          </svg>
          <span
            style={{
              fontFamily: "Gelasio",
              fontSize: "40px",
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: "#12161C",
            }}
          >
            GDArena
          </span>
        </div>

        {/* Main editorial headline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "980px",
          }}
        >
          <div
            style={{
              fontFamily: "Gelasio",
              fontSize: "66px",
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              color: "#12161C",
            }}
          >
            Practise group discussions with an AI panel, anytime.
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.4,
              color: "#3B4351",
              fontFamily: "sans-serif",
            }}
          >
            Timed voice-first rooms with distinct AI personas, live per-turn
            scoring, and structured feedback reports.
          </div>
        </div>

        {/* Bottom verified facts strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "2px solid #DAD4C8",
            paddingTop: "24px",
            fontFamily: "sans-serif",
            fontSize: "20px",
            color: "#3B4351",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <span
              style={{
                backgroundColor: "#1E40AF",
                color: "#FFFFFF",
                padding: "6px 14px",
                borderRadius: "6px",
                fontWeight: 600,
                fontSize: "18px",
              }}
            >
              2 to 10 seats
            </span>
            <span
              style={{
                backgroundColor: "#FFFBEB",
                color: "#78350F",
                border: "1px solid #FCD34D",
                padding: "6px 14px",
                borderRadius: "6px",
                fontWeight: 600,
                fontSize: "18px",
              }}
            >
              4 scoring criteria
            </span>
            <span
              style={{
                backgroundColor: "#FFFFFF",
                color: "#12161C",
                border: "1px solid #DAD4C8",
                padding: "6px 14px",
                borderRadius: "6px",
                fontWeight: 600,
                fontSize: "18px",
              }}
            >
              3D &amp; 2D table
            </span>
          </div>
          <span style={{ color: "#1E40AF", fontWeight: 600 }}>
            gdarena-4h9r.onrender.com
          </span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: "Gelasio",
          data: fontData,
          style: "normal",
          weight: 700,
        },
      ],
    }
  );
}

