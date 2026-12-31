import { Router, Response } from "express";
import z from "zod";
import { AuthRequest, requireAuth } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import bcrypt from "bcryptjs";

const registerSchema = z.object({
  name: z.string().trim().min(1),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(6).max(20),
});

const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1),
});

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const router = Router();

async function createSessionAndCookie(res: Response, userId: string) {
  const session = await prisma.session.create({
    data: {
      userId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });

  res.cookie("sid", session.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
}

router.post("/register", async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.safeParse(registerSchema, req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: "Invalid data" });
    }

    const { name, email, password } = parsed.data;
    const exists = await prisma.user.findUnique({
      where: {
        email,
      },
    });
    if (exists) {
      return res.status(409).json({ message: "User already exists" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: hashedPassword,
      },
      select: {
        name: true,
        email: true,
        id: true,
      },
    });
    await createSessionAndCookie(res, newUser.id);
    return res.status(201).json({ user: newUser });
  } catch (err) {
    res.status(500).json({ message: "Internal server error" });
  }
});

router.post("/login", async (req: AuthRequest, res: Response) => {
  const parsed = z.safeParse(loginSchema, req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid data" });
  }

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (!user) {
    return res.status(401).json({ message: "Mail or password is wrong" });
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);

  if (!isValid) {
    return res.status(401).json({ message: "Mail or password is wrong" });
  }

  await createSessionAndCookie(res, user.id);
  return res
    .status(200)
    .json({ user: { id: user.id, name: user.name, email: user.email } });
});

router.post("/logout", requireAuth, async (req: AuthRequest, res: Response) => {
  await prisma.session.deleteMany({ where: { id: req.sessionId } });
  res.clearCookie("sid", { path: "/" });
  return res.status(200).json({ ok: true });
});

router.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  return res.status(200).json({
    user: req.user,
  });
});

export const authRouter = router;
