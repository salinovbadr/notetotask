import React from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { Toaster } from "sonner";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import AuthCallback from "./pages/AuthCallback";
import Capture from "./pages/Capture";
import Inbox from "./pages/Inbox";
import Tasks from "./pages/Tasks";
import Settings from "./pages/Settings";

function AppRouter() {
  const location = useLocation();
  // Synchronous check during render — handles OAuth fragment race condition
  if (location.hash?.includes("session_id=")) {
    return <AuthCallback />;
  }
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/capture" replace />} />
        <Route path="/capture" element={<Capture />} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/capture" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          <AppRouter />
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: "#1F1B16",
                color: "#FAF7F2",
                fontFamily: "JetBrains Mono, monospace",
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.14em",
                borderRadius: 0,
                border: "1px solid #1F1B16",
              },
            }}
          />
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
