import { Link, useParams } from "react-router-dom";
import { ChevronRight, Laptop, ShieldCheck } from "lucide-react";
import { faqsWithDefaults, seoFor, toolMeta } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { ToolRunner } from "../components/ToolRunner.tsx";
import { ToolCard } from "../components/ToolCard.tsx";
import { useSeo } from "../lib/seo.ts";
import { icon } from "../lib/icons.ts";
import { NotFound } from "./NotFound.tsx";

export function ToolPage() {
  const { toolId } = useParams<{ toolId: string }>();
  const tool = toolId ? registry.get(toolId) : undefined;

  // A hook cannot be called conditionally, so bail before any hook runs.
  if (!tool) return <NotFound />;
  return <ToolPageBody key={tool.id} toolId={tool.id} />;
}

function ToolPageBody({ toolId }: { toolId: string }) {
  const tool = registry.require(toolId);
  const seo = seoFor(tool);
  const faqs = faqsWithDefaults(seo);
  const Icon = icon(tool.icon);
  const related = seo.related.map((id) => registry.get(id)).filter((t): t is NonNullable<typeof t> => !!t);

  useSeo(toolMeta(tool));

  return (
    <article>
      <div className="border-b border-ink-800 bg-grid">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-1.5 text-xs text-ink-400">
            <Link to="/" className="hover:text-ink-200">Home</Link>
            <ChevronRight className="h-3 w-3" aria-hidden />
            <Link to="/tools" className="hover:text-ink-200">Tools</Link>
            <ChevronRight className="h-3 w-3" aria-hidden />
            <Link to={`/tools/category/${tool.category}`} className="capitalize hover:text-ink-200">{tool.category}</Link>
            <ChevronRight className="h-3 w-3" aria-hidden />
            <span className="text-ink-200">{tool.name}</span>
          </nav>

          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-ink-700 bg-ink-900">
              <Icon className="h-6 w-6 text-accent-400" aria-hidden />
            </span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{seo.h1}</h1>
              <p className="mt-2 max-w-2xl leading-relaxed text-ink-300">{tool.blurb}</p>
            </div>
          </div>

          <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-accent-600/30 bg-accent-600/5 px-3 py-1.5 text-xs text-accent-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Runs in this tab. Your file is never sent anywhere.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <ToolRunner tool={tool} />
      </div>

      <div className="mx-auto max-w-4xl space-y-14 px-4 pb-16 sm:px-6">
        <section>
          <h2 className="text-xl font-bold tracking-tight">About the {tool.name.toLowerCase()}</h2>
          <p className="mt-3 leading-relaxed text-ink-200">{seo.intro}</p>
        </section>

        <section>
          <h2 className="text-xl font-bold tracking-tight">How to use it</h2>
          <ol className="mt-4 space-y-3">
            {seo.howTo.map((step, i) => (
              <li key={i} className="flex gap-3.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-800 text-sm font-semibold">
                  {i + 1}
                </span>
                <p className="pt-0.5 leading-relaxed text-ink-200">{step}</p>
              </li>
            ))}
          </ol>
        </section>

        {tool.desktopAdvantage && (
          <section className="rounded-xl border border-ink-800 bg-ink-850/60 p-5">
            <h2 className="flex items-center gap-2 font-semibold">
              <Laptop className="h-4 w-4 text-accent-400" aria-hidden />
              Worth installing the app for this one
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-300">{tool.desktopAdvantage}</p>
            <Link to="/download" className="mt-4 inline-block text-sm text-accent-400 hover:underline">
              Get the desktop app
            </Link>
          </section>
        )}

        <section>
          <h2 className="text-xl font-bold tracking-tight">Questions</h2>
          <div className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-800">
            {faqs.map((f, i) => (
              <details key={i} className="group bg-ink-850/40 open:bg-ink-850">
                <summary className="cursor-pointer list-none px-5 py-4 font-medium transition-colors hover:text-accent-400">
                  <span className="flex items-start gap-3">
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-400 transition-transform group-open:rotate-90" aria-hidden />
                    {f.q}
                  </span>
                </summary>
                <p className="px-5 pb-5 pl-12 text-sm leading-relaxed text-ink-300">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {related.length > 0 && (
          <section>
            <h2 className="text-xl font-bold tracking-tight">Related tools</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {related.map((t) => (
                <ToolCard key={t.id} tool={t} />
              ))}
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
