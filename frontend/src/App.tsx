import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { DisplayPage } from "./pages/DisplayPage";
import { PlayerPage } from "./pages/PlayerPage";
import { HostPage } from "./pages/HostPage";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/display/:gameId" element={<DisplayPage />} />
        <Route path="/player/:gameId" element={<PlayerPage />} />
        <Route path="/host/:gameId" element={<HostPage />} />
        <Route path="/host" element={<HostPage />} />
        <Route path="*" element={<Navigate to="/host" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
