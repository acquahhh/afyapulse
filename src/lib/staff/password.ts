/** Letters and digits that can't be confused when read aloud or copied (no 0/O, 1/l/I). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A random temporary password like "kX7p-9mRt-Vb3q-Hn4w" (about 95 bits). */
export function generateTempPassword(groups = 4, groupSize = 4): string {
  const bytes = new Uint8Array(groups * groupSize);
  crypto.getRandomValues(bytes);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]);
  return Array.from({ length: groups }, (_, i) => chars.slice(i * groupSize, (i + 1) * groupSize).join("")).join("-");
}

export const MIN_PASSWORD_LENGTH = 10;
