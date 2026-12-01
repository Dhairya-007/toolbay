import { Link } from "react-router-dom";
import { registry } from "@toolbay/engines";
import { Hero } from "../components/Layout.tsx";

export function NotFound() {
  return (
    <Hero
      index="404"
      title="That page does not exist"
      lead="The tool you were after may have been renamed. Here is everything that does exist."
    >
      <Link to="/tools" className="btn btn-primary mt-9">
        Browse all {registry.tools.length} tools
      </Link>
    </Hero>
  );
}
