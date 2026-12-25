import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = "ML Games Lab: three browser games built on real machine learning";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage("ML Games Lab", "Three games you win by understanding how a learning algorithm behaves.", [
    "#7bd88f",
    "#ffb454",
    "#6cb6ff",
  ]);
}
