import { useState, type FormEvent } from "react";
import { ArrowLeft, Save, LogOut, Users, X } from "lucide-react";
import { api, type User, type Workspace } from "../api";

interface HeaderProps {
  workspace: Workspace;
  user: User;
  onWorkspaceUpdated: (workspace: Workspace) => void;
  onBack: () => void;
  onLogout: () => void;
}

const Header = ({
  workspace,
  user,
  onWorkspaceUpdated,
  onBack,
  onLogout,
}: HeaderProps) => {
  const [saveLabel, setSaveLabel] = useState("Save");
  const [showMembers, setShowMembers] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberMsg, setMemberMsg] = useState("");

  const isOwner = workspace.ownerId === user.id;

  const refreshWorkspace = async () => {
    const { workspace: updated } = await api.getWorkspace(workspace.id);
    onWorkspaceUpdated(updated);
  };

  const handleSave = async () => {
    setSaveLabel("Saving...");
    try {
      await api.saveWorkspace(workspace.id);
      setSaveLabel("Saved!");
      setTimeout(() => setSaveLabel("Save"), 1500);
    } catch {
      setSaveLabel("Error");
      setTimeout(() => setSaveLabel("Save"), 1500);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setMemberMsg("");
    try {
      await api.addMember(workspace.id, memberEmail.trim());
      setMemberEmail("");
      setMemberMsg("Collaborator added!");
      await refreshWorkspace();
    } catch (err) {
      setMemberMsg(err instanceof Error ? err.message : "Failed to add member");
    }
  };

  const handleRemoveMember = async (memberUserId: string) => {
    setMemberMsg("");
    try {
      await api.removeMember(workspace.id, memberUserId);
      setMemberMsg("Member removed.");
      await refreshWorkspace();
    } catch (err) {
      setMemberMsg(err instanceof Error ? err.message : "Failed to remove");
    }
  };

  return (
    <>
      <header className="bg-gray-800 text-white px-4 py-2.5 flex justify-between items-center border-b border-gray-700">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 bg-gray-700 hover:bg-gray-600 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer"
          >
            <ArrowLeft size={14} /> Dashboard
          </button>
          <div className="w-8 h-8 bg-sky-500 rounded-md flex items-center justify-center font-bold">
            C
          </div>
          <h1 className="text-base font-semibold">CodeCollab</h1>
        </div>

        <p className="text-sm text-gray-300 font-medium">{workspace.name}</p>

        <div className="flex items-center gap-2.5">
          <span className="text-xs text-gray-400 hidden sm:inline">
            {user.name}
          </span>
          <button
            onClick={() => {
              setShowMembers(true);
              setMemberMsg("");
              void refreshWorkspace();
            }}
            className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 transition-colors px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer"
          >
            <Users size={14} /> Members ({workspace.workspaceMembers.length})
          </button>
          <button
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 transition-colors px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer"
          >
            <Save size={14} /> {saveLabel}
          </button>
          <button
            onClick={onLogout}
            className="bg-gray-700 hover:bg-gray-600 transition-colors p-1.5 rounded-md cursor-pointer"
            title="Logout"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {showMembers && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-md bg-gray-800 border border-gray-700 rounded-xl p-5 text-white">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold">Members — {workspace.name}</h3>
              <button
                onClick={() => setShowMembers(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {isOwner && (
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
                  className="bg-sky-600 hover:bg-sky-700 px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer"
                >
                  Add
                </button>
              </form>
            )}

            {memberMsg && (
              <p className="text-xs text-sky-300 mb-3">{memberMsg}</p>
            )}

            <ul className="space-y-2 max-h-56 overflow-y-auto">
              {workspace.workspaceMembers.map((m) => (
                <li
                  key={m.userId}
                  className="flex items-center justify-between bg-gray-900 px-3 py-2 rounded-md text-sm"
                >
                  <div>
                    <p className="font-medium">{m.user.name}</p>
                    <p className="text-xs text-gray-400">{m.user.email}</p>
                  </div>
                  {m.userId === workspace.ownerId ? (
                    <span className="text-xs text-sky-400">Owner</span>
                  ) : isOwner ? (
                    <button
                      onClick={() => void handleRemoveMember(m.userId)}
                      className="text-xs text-red-400 hover:text-red-300 cursor-pointer"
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
    </>
  );
};

export default Header;
