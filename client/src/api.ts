export interface User {
  id: string;
  name: string;
  email: string;
}

export interface WorkspaceMemberItem {
  userId: string;
  addedAt: string;
  user: User;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  owner: User;
  workspaceMembers: WorkspaceMemberItem[];
  activeUsers?: number;
  lastActivityAt?: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () => request<{ user: User }>("/api/auth/me"),
  register: (body: { name: string; email: string; password: string }) =>
    request<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  listWorkspaces: () => request<{ workspaces: Workspace[] }>("/api/workspaces"),
  getWorkspace: (id: string) =>
    request<{ workspace: Workspace }>(`/api/workspaces/${id}`),
  createWorkspace: (name: string) =>
    request<{ workspace: Workspace }>("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteWorkspace: (id: string) =>
    request<{ message: string }>(`/api/workspaces/${id}`, {
      method: "DELETE",
    }),
  addMember: (workspaceId: string, email: string) =>
    request<{ member: WorkspaceMemberItem }>(
      `/api/workspaces/${workspaceId}/members`,
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
    ),
  removeMember: (workspaceId: string, memberUserId: string) =>
    request<{ ok: boolean }>(
      `/api/workspaces/${workspaceId}/members/${memberUserId}`,
      { method: "DELETE" },
    ),
  saveWorkspace: (workspaceId: string) =>
    request<{ savedAt: string }>(`/api/workspaces/${workspaceId}/save`, {
      method: "POST",
    }),
};
