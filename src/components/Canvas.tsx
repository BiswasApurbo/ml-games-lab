import type { ComponentProps } from "react";
import type { Surface } from "@/lib/hooks";

/** A `<canvas>` connected to the surface that draws on it. */
export function Canvas({ surface, ...props }: ComponentProps<"canvas"> & { surface: Surface }) {
  const { attach } = surface;
  return <canvas ref={attach} {...props} />;
}
