import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout.tsx";
import { Home } from "./pages/Home.tsx";
import { Tools } from "./pages/Tools.tsx";
import { ToolPage } from "./pages/ToolPage.tsx";
import { Agents } from "./pages/Agents.tsx";
import { Download } from "./pages/Download.tsx";
import { Privacy } from "./pages/Privacy.tsx";
import { NotFound } from "./pages/NotFound.tsx";

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/tools" element={<Tools />} />
        <Route path="/tools/category/:category" element={<Tools />} />
        <Route path="/tools/:toolId" element={<ToolPage />} />
        <Route path="/agents" element={<Agents />} />
        <Route path="/download" element={<Download />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
