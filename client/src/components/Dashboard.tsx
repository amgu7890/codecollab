import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2, Users, LogOut, X } from "lucide-react";
import { api, type User, type Workspace } from "../api";

interface DashboardProps {
  user: User;
  onOpenWorkspace: (workspace: Workspace) => void;
  onLogout: () => void;
}

const Dashboard = ({ user, onOpenWorkspace, onLogout }: DashboardProps) => {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [managingWs, setManagingWs] = useState<Workspace | null>(null);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberMsg, setMemberMsg] = useState("");

  const fetchWorkspaces = async () => {
    try {
      const { workspaces: list } = await api.listWorkspaces();
      setWorkspaces(list);
      setManagingWs((prev) =>
        prev ? (list.find((w) => w.id === prev.id) ?? null) : null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchWorkspaces();
    const interval = setInterval(() => void fetchWorkspaces(), 5000);
    return () => clearInterval(interval);
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError("Type a project name in the box to the left first.");
      nameInputRef.current?.focus();
      return;
    }
    setError("");
    setCreating(true);
    try {
      await api.createWorkspace(newName.trim());
      setNewName("");
      await fetchWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (wsId: string) => {
    try {
      await api.deleteWorkspace(wsId);
      await fetchWorkspaces();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!managingWs || !memberEmail.trim()) return;
    setMemberMsg("");
    try {
      await api.addMember(managingWs.id, memberEmail.trim());
      setMemberEmail("");
      setMemberMsg("Collaborator added!");
      await fetchWorkspaces();
    } catch (err) {
      setMemberMsg(err instanceof Error ? err.message : "Failed to add member");
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    if (!managingWs) return;
    try {
      await api.removeMember(managingWs.id, memberUserId);
      await fetchWorkspaces();
    } catch (err) {
      setMemberMsg(err instanceof Error ? err.message : "Failed to remove");
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      <header className="bg-gray-800 border-b border-gray-700 px-6 py-3 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-sky-500 rounded-md flex items-center justify-center font-bold text-lg">
            C
          </div>
          <h1 className="text-lg font-semibold">CodeCollab Projects</h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-300">
            {user.name} <span className="text-gray-500">({user.email})</span>
          </span>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-md text-sm"
          >
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-6">
        <form onSubmit={handleCreate} className="flex gap-3 mb-6">
          <input
            ref={nameInputRef}
            type="text"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (error) setError("");
            }}
            placeholder="New project name (e.g. Portfolio Playground)"
            className="flex-1 bg-gray-800 border border-gray-700 rounded-md px-4 py-2 text-sm focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={creating}
            className="flex items-center gap-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 px-4 py-2 rounded-md text-sm font-medium cursor-pointer"
          >
            <Plus size={16} /> {creating ? "Creating..." : "Create Project"}
          </button>
        </form>

        {error && (
          <p className="mb-4 text-sm text-red-400 bg-red-950/50 border border-red-800 rounded px-3 py-2">
            {error}
          </p>
        )}

        {loading ? (
          <p className="text-gray-400 text-sm">Loading workspaces...</p>
        ) : workspaces.length === 0 ? (
          <div className="text-center py-16 bg-gray-800/50 border border-gray-800 rounded-xl text-gray-400">
            No projects yet. Create one above to start coding!
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {workspaces.map((ws) => {
              const isOwner = ws.ownerId === user.id;
              const activeCount = ws.activeUsers ?? 0;

              return (
                <div
                  key={ws.id}
                  onClick={() => onOpenWorkspace(ws)}
                  className="bg-gray-800 border border-gray-700 hover:border-sky-500 rounded-xl p-4 cursor-pointer transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h2 className="font-semibold text-base truncate">
                        {ws.name}
                      </h2>
                      {activeCount > 0 && (
                        <span className="shrink-0 text-xs bg-green-900/60 text-green-300 border border-green-700 px-2 py-0.5 rounded-full">
                          {activeCount} active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400">
                      Owner: {ws.owner.name}{" "}
                      {isOwner && (
                        <span className="text-sky-400 ml-1">(You)</span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      {ws.workspaceMembers.length} member
                      {ws.workspaceMembers.length === 1 ? "" : "s"}
                    </p>
                  </div>

                  <div
                    className="flex items-center justify-between pt-3 border-t border-gray-700/70"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => {
                        setManagingWs(ws);
                        setMemberMsg("");
                      }}
                      className="flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300"
                    >
                      <Users size={14} />{" "}
                      {isOwner ? "Manage Members" : "View Members"}
                    </button>

                    {isOwner && (
                      <button
                        onClick={() => void handleDelete(ws.id)}
                        className="text-gray-400 hover:text-red-400 p-1"
                        title="Delete project"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {managingWs && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-gray-800 border border-gray-700 rounded-xl p-5">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold">Members — {managingWs.name}</h3>
              <button
                onClick={() => setManagingWs(null)}
                className="text-gray-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {managingWs.ownerId === user.id && (
              <form onSubmit={handleAddMember} className="flex gap-2 mb-4">
                <input
                  type="email"
                  required
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Collaborator's registered email"
                  className="flex-1 bg-gray-900 border border-gray-700 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="bg-sky-600 hover:bg-sky-700 px-3 py-1.5 rounded-md text-sm font-medium"
                >
                  Add
                </button>
              </form>
            )}

            {memberMsg && (
              <p className="text-xs text-sky-300 mb-3">{memberMsg}</p>
            )}

            <ul className="space-y-2 max-h-56 overflow-y-auto">
              {managingWs.workspaceMembers.map((m) => (
                <li
                  key={m.userId}
                  className="flex items-center justify-between bg-gray-900 px-3 py-2 rounded-md text-sm"
                >
                  <div>
                    <p className="font-medium">{m.user.name}</p>
                    <p className="text-xs text-gray-400">{m.user.email}</p>
                  </div>
                  {m.userId === managingWs.ownerId ? (
                    <span className="text-xs text-sky-400">Owner</span>
                  ) : managingWs.ownerId === user.id ? (
                    <button
                      onClick={() => void handleRemoveMember(m.userId)}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
