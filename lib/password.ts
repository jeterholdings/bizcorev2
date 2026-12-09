import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, hash: string) {
  try {
    const [salt, value] = hash.split(":");
    const actual = Buffer.from(value, "hex");
    return timingSafeEqual(scryptSync(password, salt, 64), actual);
  } catch {
    return false;
  }
}
export const sessionHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
