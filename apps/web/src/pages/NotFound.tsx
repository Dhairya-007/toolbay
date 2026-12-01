import { Link } from "react-router-dom";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";

export function NotFound() {
  return (
    <>
      <Hero title="That page does not exist">
        <p className="mt-5 max-w-xl leading-relaxed text-ink-300">
          The tool you were after may have been renamed. Here is everything that does exist.
        </p>
        <Link
          to="/tools"
          className="mt-7 inline-block rounded-xl bg-accent-500 px-5 py-3 font-semibold text-ink-950 hover:bg-accent-400"
        >
          Browse all {registry.tools.length} tools
        </Link>
      </Hero>
    </>
  );
}
