import type { Metadata } from "next";
import Link from "next/link";
import { GAMES } from "@/lib/games";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  const links = [
    { href: "/", label: "All games" },
    ...Object.values(GAMES).map((g) => ({ href: `/games/${g.slug}`, label: g.title })),
  ];
  return (
    <main className="mx-auto max-w-2xl px-4 py-24">
      <h1 className="text-4xl font-bold tracking-tight">There is no page here</h1>
      <p className="mt-4 text-muted">The address may be mistyped, or the page may have moved. These all work:</p>
      <ul className="mt-6">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
