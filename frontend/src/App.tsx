import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { DisplayPage } from "./pages/DisplayPage";
import { PlayerPage } from "./pages/PlayerPage";
import { Cabinet } from "./pages/Cabinet";

const Roadmap = lazy(() => import("./pages/roadmap/Roadmap"));

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/roadmap" element={<Suspense fallback="Загрузка…"><Roadmap /></Suspense>} />
        <Route path="/display/:gameId" element={<DisplayPage />} />
        <Route path="/player" element={<PlayerPage />} />
        <Route path="/player/:gameId" element={<PlayerPage />} />
        <Route path="/host/:gameId" element={<Cabinet host />} />
        <Route path="/host" element={<Cabinet host />} />
        <Route path="/library" element={<Cabinet library />} />
        <Route path="/dashboard" element={<Cabinet />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
