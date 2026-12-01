import { Link, NavLink, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { BRAND } from "@toolbay/toolkit";
import { Reveal, RevealHeading } from "./Reveal.tsx";
import { ThemeToggle } from "./ThemeToggle.tsx";

const NAV = [
  { to: "/tools", label: "Tools" },
  { to: "/agents", label: "Agents" },
  { to: "/download", label: "Download" },
  { to: "/privacy", label: "Privacy" },
];

/**
 * The wordmark.
 *
 * Drawn rather than set in the body face: a logo that is just the product name
 * in the same font as the navigation beside it reads as a placeholder. The
 * square and the gap give it a mark without adding an icon.
 */
function Wordmark() {
  return (
    <span className="flex items-baseline gap-[0.4rem]">
      <span
        aria-hidden
        className="relative top-[-0.08em] inline-block h-[0.62em] w-[0.62em] bg-accent"
      />
      <span className="text-[1.0625rem] font-semibold tracking-[-0.03em]">{BRAND.name}</span>
    </span>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      <header className="rule-b sticky top-0 z-40 bg-paper/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[76rem] items-center gap-8 px-6 py-4 lg:px-10">
          <Link to="/" aria-label={`${BRAND.name} home`}>
            <Wordmark />
          </Link>

          <nav className="hidden items-center gap-7 md:flex" aria-label="Main">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `text-[0.9375rem] transition-colors ${
                    isActive ? "text-ink" : "text-ink-muted hover:text-ink"
                  }`
                }
              >
                {({ isActive }) => (
                  <span className="relative">
                    {item.label}
                    {isActive && <span className="absolute -bottom-[3px] left-0 h-px w-full bg-accent" />}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-4">
            {/* A visible affordance for the palette: a shortcut nobody knows
                about is a shortcut nobody uses. */}
            <button
              type="button"
              className="palette-trigger hidden lg:inline-flex"
              onClick={() =>
                window.dispatchEvent(
                  new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
                )
              }
            >
              Find a tool
              <kbd>{"\u2318K"}</kbd>
            </button>
            <ThemeToggle />
            <a
              href={BRAND.repoUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="hidden text-[0.9375rem] text-ink-muted transition-colors hover:text-ink sm:block"
            >
              GitHub
            </a>
            <Link to="/download" className="btn btn-primary hidden sm:inline-flex">
              Get the app
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="text-[0.9375rem] text-ink-muted md:hidden"
              aria-expanded={open}
            >
              {open ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {open && (
          <nav className="rule-t md:hidden" aria-label="Mobile">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className="rule-b block px-6 py-3.5 text-[0.9375rem] last:border-b-0"
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        {children}
      </main>

      <footer className="rule-t mt-32">
        <div className="mx-auto max-w-[76rem] px-6 py-14 lg:px-10">
          <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div>
              <Wordmark />
              <p className="measure mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">
                {BRAND.tagline}. Free and open source, and built so your files never reach a
                server &mdash; because there isn&rsquo;t one.
              </p>
            </div>

            <FooterColumn
              title="Tools"
              links={[
                { to: "/tools/category/image", label: "Image" },
                { to: "/tools/category/video", label: "Video" },
                { to: "/tools/category/math", label: "Maths" },
                { to: "/tools", label: "All 27" },
              ]}
            />
            <FooterColumn
              title="Project"
              links={[
                { to: "/agents", label: "Agents" },
                { to: "/privacy", label: "Privacy" },
                { to: "/download", label: "Download" },
              ]}
              external={[
                { href: BRAND.repoUrl, label: "Source" },
                { href: `${BRAND.repoUrl}/issues`, label: "Report a bug" },
              ]}
            />
            <div>
              <h2 className="t-label">Licence</h2>
              <p className="mt-4 text-[0.9375rem] text-ink-muted">
                {BRAND.license}, by{" "}
                <a
                  className="link"
                  href={`https://github.com/${BRAND.author}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {BRAND.author}
                </a>
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterColumn({
  title,
  links,
  external = [],
}: {
  title: string;
  links: Array<{ to: string; label: string }>;
  external?: Array<{ href: string; label: string }>;
}) {
  return (
    <div>
      <h2 className="t-label">{title}</h2>
      <ul className="mt-4 space-y-2 text-[0.9375rem]">
        {links.map((l) => (
          <li key={l.to}>
            <Link className="text-ink-muted transition-colors hover:text-accent" to={l.to}>
              {l.label}
            </Link>
          </li>
        ))}
        {external.map((l) => (
          <li key={l.href}>
            <a
              className="text-ink-muted transition-colors hover:text-accent"
              href={l.href}
              target="_blank"
              rel="noreferrer noopener"
            >
              {l.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The page opener.
 *
 * `index` is the Swiss device that replaces the pill badge: a small numbered or
 * labelled marker sitting above a large title, on its own baseline.
 */
export function Hero({
  index,
  title,
  lead,
  children,
}: {
  index?: string;
  title: string;
  lead?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rule-b">
      <div className="mx-auto max-w-[76rem] px-6 pb-16 pt-14 sm:pt-20 lg:px-10">
        {index && (
          <Reveal as="p" className="t-label mb-7">
            {index}
          </Reveal>
        )}
        <RevealHeading lines={[title]} className="t-display max-w-[16ch]" />
        {lead && (
          <Reveal delay={160}>
            <p className="t-lead measure-wide mt-7">{lead}</p>
          </Reveal>
        )}
        {children}
      </div>
    </div>
  );
}
