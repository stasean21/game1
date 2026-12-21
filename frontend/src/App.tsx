import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { DisplayPage } from "./pages/DisplayPage";
import { PlayerPage } from "./pages/PlayerPage";
import { HostPage } from "./pages/HostPage";

const Roadmap = lazy(() => import("./pages/roadmap/Roadmap"));

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/roadmap" element={<Suspense fallback="Загрузка…"><Roadmap /></Suspense>} />
        <Route path="/display/:gameId" element={<DisplayPage />} />
        <Route path="/player/:gameId" element={<PlayerPage />} />
        <Route path="/host/:gameId" element={<HostPage />} />
        <Route path="/host" element={<HostPage />} />
        <Route path="*" element={<Navigate to="/host" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
