import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { DisplayPage } from "./pages/DisplayPage";
import { PlayerPage } from "./pages/PlayerPage";
import { HostPage } from "./pages/HostPage";
import { SetsListPage } from "./pages/SetsListPage";
import { SetEditorPage } from "./pages/SetEditorPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ProfilePage } from "./pages/ProfilePage";
import { AuthProvider } from "./context/AuthContext";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/display/:gameId" element={<DisplayPage />} />
          <Route path="/player/:gameId" element={<PlayerPage />} />
          <Route path="/host/:gameId" element={<HostPage />} />
          <Route path="/host" element={<HostPage />} />
          <Route path="/sets" element={<SetsListPage />} />
          <Route path="/sets/:setId" element={<SetEditorPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/host" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
