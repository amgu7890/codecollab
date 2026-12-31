import { Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma";

export interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
  };

  sessionId?: string;
}
export async function getUserFromSessionId(sid?: string) {
  if (!sid) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { id: sid },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) {
    return null;
  }

  return session.user;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const sid = req.cookies?.sid as string | undefined;
  if (!sid) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }
  const user = await getUserFromSessionId(sid);
  if (!user) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  req.user = user;
  req.sessionId = sid;
  next();
}
