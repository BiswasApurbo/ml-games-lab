import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** Link-preview card. Colours are literal because CSS variables do not exist here. */
export function ogImage(title: string, text: string, colors: string[]) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#0e1116",
        color: "#e9eef3",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 96, letterSpacing: -3 }}>{title}</div>
        <div style={{ marginTop: 28, fontSize: 38, lineHeight: 1.4, color: "#a3b0be" }}>{text}</div>
      </div>
      <div style={{ display: "flex", height: 16 }}>
        {colors.map((c) => (
          <div key={c} style={{ flex: 1, background: c }} />
        ))}
      </div>
    </div>,
    OG_SIZE,
  );
}
