import { Router, Response } from "express";
import z from "zod";
import { prisma } from "../lib/prisma";
import { AuthRequest, requireAuth } from "../middleware/auth";
import { forceSaveRoom, getRoomActivity } from "../ws/yjsServer";

export async function canAccessWorkspace(
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const member = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: workspaceId,
        userId: userId,
      },
    },
    select: {
      id: true,
    },
  });

  if (!member) {
    return false;
  }

  return true;
}

const router = Router();
router.use(requireAuth);

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

const addMemberSchema = z.object({
  email: z.email().trim().toLowerCase(),
});

router.post("/", async (req: AuthRequest, res: Response) => {
  const parsed = z.safeParse(createWorkspaceSchema, req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid data" });
  }
  const { name } = parsed.data;

  const workspace = await prisma.workspace.create({
    data: {
      name,
      ownerId: req.user!.id,
      workspaceMembers: {
        create: {
          userId: req.user!.id,
        },
      },
    },
    select: {
      id: true,
      name: true,
      ownerId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return res.status(201).json({ workspace });
});

router.get("/", async (req: AuthRequest, res: Response) => {
  const workspaces = await prisma.workspace.findMany({
    where: {
      workspaceMembers: {
        some: {
          userId: req.user!.id,
        },
      },
    },
    orderBy: {
      updatedAt: "desc",
    },
    select: {
      id: true,
      name: true,
      ownerId: true,
      createdAt: true,
      updatedAt: true,
      owner: {
        select: { id: true, name: true, email: true },
      },
      workspaceMembers: {
        select: {
          userId: true,
          addedAt: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  const enrichedWorkspaces = workspaces
    .map((workspace) => {
      const activity = getRoomActivity(workspace.id);
      return {
        ...workspace,
        activeUsers: activity.activeUsers,
        lastActivityAt: activity.lastActivityAt ?? workspace.updatedAt,
      };
    })
    .sort((a, b) => {
      if (b.activeUsers !== a.activeUsers) {
        return b.activeUsers - a.activeUsers;
      }
      return (
        new Date(b.lastActivityAt).getTime() -
        new Date(a.lastActivityAt).getTime()
      );
    });

  return res.status(200).json({ workspaces: enrichedWorkspaces });
});

router.get("/:id", async (req: AuthRequest, res: Response) => {
  const workspaceId = String(req.params.id);
  const userId = req.user!.id;

  const allowed = await canAccessWorkspace(workspaceId, userId);
  if (!allowed) {
    return res.status(403).json({ message: "Forbidden" });
  }

  const workspace = await prisma.workspace.findUnique({
    where: {
      id: workspaceId,
    },
    select: {
      id: true,
      name: true,
      ownerId: true,
      createdAt: true,
      updatedAt: true,
      owner: {
        select: { id: true, name: true, email: true },
      },
      workspaceMembers: {
        select: {
          userId: true,
          addedAt: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });

  if (!workspace) {
    return res.status(404).json({ message: "Workspace not found" });
  }

  return res.status(200).json({ workspace });
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  const workspaceId = String(req.params.id);
  const isOwner = await prisma.workspace.findFirst({
    where: {
      ownerId: req.user!.id,
      id: workspaceId,
    },
    select: {
      id: true,
    },
  });

  if (!isOwner) {
    return res.status(403).json({ message: "Forbidden" });
  }

  await prisma.workspace.delete({
    where: {
      id: workspaceId,
    },
  });

  return res.status(200).json({ message: "ok" });
});

router.post("/:id/members", async (req: AuthRequest, res: Response) => {
  const parsed = z.safeParse(addMemberSchema, req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid data" });
  }

  const email = parsed.data.email;
  const workspaceId = String(req.params.id);
  const isOwner = await prisma.workspace.findFirst({
    where: {
      ownerId: req.user!.id,
      id: workspaceId,
    },
    select: {
      id: true,
    },
  });

  if (!isOwner) {
    return res.status(403).json({ message: "Forbidden" });
  }

  const newMember = await prisma.user.findFirst({
    where: {
      email,
    },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  if (!newMember) {
    return res.status(404).json({ message: "User not found" });
  }
  const addMember = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: workspaceId,
        userId: newMember.id,
      },
    },
    select: {
      id: true,
    },
  });

  if (addMember) {
    return res.status(409).json({ message: "User already added" });
  }

  await prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId: newMember.id,
    },
  });

  res.status(201).json({ member: { userId: newMember.id, user: newMember } });
});

router.delete(
  "/:id/members/:memberUserId",
  async (req: AuthRequest, res: Response) => {
    const workspaceId = String(req.params.id);
    const memberUserId = String(req.params.memberUserId);
    const requesterId = req.user!.id;

    // 1. Check workspace exists
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { ownerId: true },
    });

    if (!workspace) {
      return res.status(404).json({ message: "Workspace not found" });
    }

    // 2. Check caller is the owner
    if (workspace.ownerId !== requesterId) {
      return res.status(403).json({ message: "Only owner can remove members" });
    }

    // 3. Owner cannot remove themselves
    if (memberUserId === workspace.ownerId) {
      return res
        .status(400)
        .json({ message: "Owner cannot remove themselves" });
    }

    // 4. Check target user is actually a member of this workspace
    const existingMember = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: workspaceId,
          userId: memberUserId,
        },
      },
      select: { id: true },
    });

    if (!existingMember) {
      return res.status(404).json({ message: "Member not found in workspace" });
    }

    // 5. Delete membership
    await prisma.workspaceMember.delete({
      where: { id: existingMember.id },
    });

    return res.status(200).json({ ok: true });
  },
);

router.post("/:id/save", async (req: AuthRequest, res: Response) => {
  const workspaceId = String(req.params.id);
  const userId = req.user!.id;

  const allowed = await canAccessWorkspace(workspaceId, userId);
  if (!allowed) {
    return res.status(403).json({ message: "Forbidden" });
  }

  await forceSaveRoom(workspaceId);
  return res.status(200).json({ savedAt: new Date().toISOString() });
});

export const workspaceRouter = router;
