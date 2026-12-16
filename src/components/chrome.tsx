"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const LINKS = [
  { href: "/", label: "Book" },
  { href: "/trades", label: "Trades" },
  { href: "/calendar", label: "Calendar" },
  { href: "/rules", label: "Rules" },
  { href: "/scorecard", label: "Score" },
];

function Icon({ name }: { name: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (name === "Trades") return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M8 6h11M8 12h11M8 18h11M5 6h.01M5 12h.01M5 18h.01" /></svg>;
  if (name === "Calendar") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect {...common} x="4" y="5" width="16" height="15" rx="2" /><path {...common} d="M8 3v4M16 3v4M4 10h16" /></svg>;
  if (name === "Rules") return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M6 12.5l3 3 9-9" /></svg>;
  if (name === "Score") return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M4 16l5-5 3 3 8-8" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path {...common} d="M5 19V5h10l4 4v10H5z" /><path {...common} d="M9 13h6M9 17h4" /></svg>;
}

function Links({ path }: { path: string }) {
  return (
    <>
      {LINKS.map((link) => {
        const active = link.href === "/" ? path === "/" : path === link.href || path.startsWith(`${link.href}/`);
        return (
          <a key={link.href} className={active ? "nav-link active" : "nav-link"} href={link.href}>
            <Icon name={link.label} />
            {link.label}
          </a>
        );
      })}
    </>
  );
}

function Clock() {
  const [text, setText] = useState("New York");
  useEffect(() => {
    const tick = () => {
      setText(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "America/New_York",
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
        }).format(new Date()),
      );
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);
  return <time className="clock">{text}</time>;
}

export function Chrome({ name, children }: { name: string; children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="app">
      <nav className="rail" aria-label="Sections">
        <p className="mark">Trade <span>Book</span></p>
        <Clock />
        <Links path={path} />
        <a className="button" href="/import">Import CSV</a>
        <p className="who">{name}</p>
      </nav>
      <div className="stage">
        <header className="mobile-top">
          <p className="mark">Trade <span>Book</span></p>
          <Clock />
        </header>
        <main className="main">{children}</main>
        <nav className="tabbar" aria-label="Sections">
          <Links path={path} />
        </nav>
      </div>
    </div>
  );
}
