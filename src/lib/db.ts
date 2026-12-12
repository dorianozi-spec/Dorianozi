import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// errorFormat "minimal": Fehlermeldungen ohne die gesendeten Daten (keine Kundendaten in den Protokollen)
export const db = globalForPrisma.prisma ?? new PrismaClient({ errorFormat: "minimal" });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
