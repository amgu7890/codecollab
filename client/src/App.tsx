import { useEffect, useState } from "react";
import { api, type User, type Workspace } from "./api";
import AuthPage from "./components/AuthPage";
import Dashboard from "./components/Dashboard";
import Header from "./components/Header";
import Layout from "./components/Layout";

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);

  useEffect(() => {
    api
      .getMe()
      .then(({ user: u }) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setActiveWorkspace(null);
    setUser(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-gray-900 text-gray-400 flex items-center justify-center text-sm">
        Loading CodeCollab...
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuth={setUser} />;
  }

  if (!activeWorkspace) {
    return (
      <Dashboard
        user={user}
        onOpenWorkspace={setActiveWorkspace}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <div className="h-screen overflow-hidden bg-gray-900 text-white flex flex-col">
      <Header
        workspace={activeWorkspace}
        user={user}
        onWorkspaceUpdated={setActiveWorkspace}
        onBack={() => setActiveWorkspace(null)}
        onLogout={handleLogout}
      />
      <div className="flex-1 min-h-0">
        <Layout workspaceId={activeWorkspace.id} userName={user.name} />
      </div>
    </div>
  );
}

export default App;
