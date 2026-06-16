import { PrismaClient } from "@prisma/client";

// ── Типы ──────────────────────────────────────────────────────────────────────

export type UserData = {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  createdAt: number;
  updatedAt: number;
};

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  displayName: string;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function deserialize(row: {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  createdAt: bigint;
  updatedAt: bigint;
}): UserData {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    displayName: row.displayName,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

// ── AuthRepository ────────────────────────────────────────────────────────────

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createUser(input: CreateUserInput): Promise<UserData> {
    const now = BigInt(Date.now());
    const row = await this.prisma.user.create({
      data: {
        id: genId(),
        email: input.email,
        passwordHash: input.passwordHash,
        displayName: input.displayName,
        createdAt: now,
        updatedAt: now,
      },
    });
    return deserialize(row);
  }

  async findByEmail(email: string): Promise<UserData | null> {
    const row = await this.prisma.user.findUnique({ where: { email } });
    return row ? deserialize(row) : null;
  }

  async findById(id: string): Promise<UserData | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? deserialize(row) : null;
  }
}
