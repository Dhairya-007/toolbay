import { Link, NavLink, useLocation } from "react-router-dom";
import { Github, Download, Sparkles, Menu, X, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { BRAND } from "@toolbay/toolkit";

const NAV = [
  { to: "/tools", label: "Tools" },
  { to: "/agents", label: "AI Agents" },
  { to: "/download", label: "Download" },
  { to: "/privacy", label: "Privacy" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
    // Client-side navigation does not reset scroll by itself.
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-3 focus:left-3 focus:rounded-lg focus:bg-accent-500 focus:px-4 focus:py-2 focus:text-ink-950 focus:font-semibold"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-ink-800 bg-ink-900/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent-500 text-ink-950">
              <ShieldCheck className="h-5 w-5" strokeWidth={2.4} aria-hidden />
            </span>
            <span className="text-[1.05rem]">{BRAND.name}</span>
          </Link>

          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    isActive ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-850 hover:text-ink-100"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <a
              href={BRAND.repoUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="hidden items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-200 transition-colors hover:border-ink-600 hover:text-ink-100 sm:flex"
            >
              <Github className="h-4 w-4" aria-hidden />
              Star on GitHub
            </a>
            <Link
              to="/download"
              className="hidden items-center gap-1.5 rounded-lg bg-accent-500 px-3 py-1.5 text-sm font-semibold text-ink-950 transition-colors hover:bg-accent-400 sm:flex"
            >
              <Download className="h-4 w-4" aria-hidden />
              Get the app
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="rounded-lg border border-ink-700 p-2 text-ink-200 md:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
            >
              {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </button>
          </div>
        </div>

        {open && (
          <nav className="border-t border-ink-800 px-4 py-2 md:hidden" aria-label="Mobile">
            {[...NAV, { to: "/download", label: "Download the app" }].map((item) => (
              <NavLink
                key={item.to + item.label}
                to={item.to}
                className="block rounded-lg px-3 py-2.5 text-sm text-ink-200 hover:bg-ink-850"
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

      <footer className="mt-20 border-t border-ink-800 bg-ink-950/60">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-5 w-5 text-accent-500" aria-hidden />
              {BRAND.name}
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-300">
              {BRAND.tagline}. Free, open source, and built so that your files never
              reach a server - because there isn't one.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink-100">Tools</h2>
            <ul className="mt-3 space-y-2 text-sm text-ink-300">
              <li><Link className="hover:text-accent-400" to="/tools/category/image">Image tools</Link></li>
              <li><Link className="hover:text-accent-400" to="/tools/category/video">Video tools</Link></li>
              <li><Link className="hover:text-accent-400" to="/tools/category/math">Maths tools</Link></li>
              <li><Link className="hover:text-accent-400" to="/tools">All tools</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold text-ink-100">Project</h2>
            <ul className="mt-3 space-y-2 text-sm text-ink-300">
              <li>
                <a className="hover:text-accent-400" href={BRAND.repoUrl} target="_blank" rel="noreferrer noopener">
                  Source code
                </a>
              </li>
              <li><Link className="hover:text-accent-400" to="/agents">AI agents</Link></li>
              <li><Link className="hover:text-accent-400" to="/privacy">Privacy</Link></li>
              <li>
                <a className="hover:text-accent-400" href={`${BRAND.repoUrl}/issues`} target="_blank" rel="noreferrer noopener">
                  Report a bug
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-ink-800 px-4 py-5 text-center text-xs text-ink-400 sm:px-6">
          {BRAND.license} licensed. Built by{" "}
          <a className="text-ink-200 hover:text-accent-400" href={`https://github.com/${BRAND.author}`} target="_blank" rel="noreferrer noopener">
            {BRAND.author}
          </a>
          .
        </div>
      </footer>
    </div>
  );
}

export function Hero({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="border-b border-ink-800 bg-grid">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        {eyebrow && (
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-accent-600/40 bg-accent-600/10 px-3 py-1 text-xs font-medium text-accent-400">
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
            {eyebrow}
          </p>
        )}
        <h1 className="max-w-3xl text-balance text-3xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}
