// Prisma 7 does not auto-load .env, and neither does Node here.
import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export const DATABASE_URL = required("DATABASE_URL");
export const PORT = Number(process.env.PORT ?? 3000);
