import { Link, useParams } from "react-router-dom";
import { faqsWithDefaults, seoFor, toolMeta } from "@toolbay/toolkit";
import { registry } from "@toolbay/engines";
import { ToolRunner } from "../components/ToolRunner.tsx";
import { ToolRow } from "../components/ToolCard.tsx";
import { useSeo } from "../lib/seo.ts";
import { NotFound } from "./NotFound.tsx";

export function ToolPage() {
  const { toolId } = useParams<{ toolId: string }>();
  const tool = toolId ? registry.get(toolId) : undefined;
  // Hooks cannot run conditionally, so bail before the body mounts any.
  if (!tool) return <NotFound />;
  return <ToolPageBody key={tool.id} toolId={tool.id} />;
}

function ToolPageBody({ toolId }: { toolId: string }) {
  const tool = registry.require(toolId);
  const seo = seoFor(tool);
  const faqs = faqsWithDefaults(seo);
  const related = seo.related.map((id) => registry.get(id)).filter((t): t is NonNullable<typeof t> => !!t);

  useSeo(toolMeta(tool));

  return (
    <article>
      <header className="rule-b">
        <div className="mx-auto max-w-[76rem] px-6 pb-12 pt-10 lg:px-10">
          <nav aria-label="Breadcrumb" className="t-data mb-8 flex flex-wrap items-center gap-2 text-ink-faint">
            <Link to="/" className="transition-colors hover:text-ink">Home</Link>
            <span aria-hidden>/</span>
            <Link to="/tools" className="transition-colors hover:text-ink">Tools</Link>
            <span aria-hidden>/</span>
            <Link to={`/tools/category/${tool.category}`} className="capitalize transition-colors hover:text-ink">
              {tool.category}
            </Link>
          </nav>

          <h1 className="t-title max-w-[18ch]">{seo.h1}</h1>
          <p className="t-lead measure-wide mt-6">{tool.blurb}</p>
          <p className="t-data mt-8 text-accent">Runs in this tab. Your file is never sent anywhere.</p>
        </div>
      </header>

      <div className="mx-auto max-w-[76rem] px-6 py-14 lg:px-10">
        <ToolRunner tool={tool} />
      </div>

      <div className="mx-auto max-w-[76rem] px-6 pb-8 lg:px-10">
        <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            <section>
              <h2 className="t-label">About</h2>
              <p className="measure-wide mt-5 text-[1.0625rem] leading-relaxed">{seo.intro}</p>
            </section>

            <section className="mt-16">
              <h2 className="t-label">How to use it</h2>
              <ol className="mt-6">
                {seo.howTo.map((step, i) => (
                  <li
                    key={i}
                    className="rule-b grid grid-cols-[2.5rem_1fr] gap-x-4 py-4 first:border-t first:border-rule"
                  >
                    <span className="t-data text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                    <span className="measure-wide leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="mt-16">
              <h2 className="t-label">Questions</h2>
              <div className="mt-6">
                {faqs.map((f, i) => (
                  <details key={i} className="rule-b group py-4 first:border-t first:border-rule">
                    <summary className="flex cursor-pointer items-baseline gap-4 font-medium transition-colors hover:text-accent">
                      <span aria-hidden className="t-data text-ink-faint group-open:text-accent">
                        {"+"}
                      </span>
                      {f.q}
                    </summary>
                    <p className="measure-wide mt-3 pl-8 text-[0.9375rem] leading-relaxed text-ink-muted">
                      {f.a}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            {tool.desktopAdvantage && (
              <section className="rule-t pt-6">
                <h2 className="t-label">Worth the app</h2>
                <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">
                  {tool.desktopAdvantage}
                </p>
                <Link to="/download" className="link mt-4 inline-block text-[0.9375rem]">
                  Get the desktop app
                </Link>
              </section>
            )}
          </aside>
        </div>
      </div>

      {related.length > 0 && (
        <section className="mx-auto max-w-[76rem] px-6 pb-8 lg:px-10">
          <div className="rule-b-strong pb-3">
            <h2 className="t-label">Related tools</h2>
          </div>
          <div>
            {related.map((t, i) => (
              <ToolRow key={t.id} tool={t} index={i} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
