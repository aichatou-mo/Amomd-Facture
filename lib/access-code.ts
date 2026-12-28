import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans O/0/I/1 ambigus

function randomSegment(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

/**
 * Génère un code d'accès cryptographiquement fort (jamais basé sur Math.random).
 * Format : PREFIX-XXXX-XXXX
 */
export function generateSecureAccessCode(prefix: string = "AMF"): string {
  const clean =
    prefix.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "AMF";
  return `${clean}-${randomSegment(4)}-${randomSegment(4)}`;
}

/**
 * Masque un code d'accès pour affichage sécurisé (ex: ••••-7K9P).
 */
export function maskAccessCodeHint(code: string): string {
  const normalized = code.trim().toUpperCase();
  const suffix = normalized.slice(-4);
  return `••••-${suffix}`;
}

/**
 * Hache un code d'accès avec scrypt + sel aléatoire unique.
 * Format stocké : saltHex:hashHex
 */
export function hashAccessCode(code: string): string {
  const normalized = code.trim().toUpperCase();
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(normalized, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Vérifie un code d'accès en temps constant (protection contre les attaques temporelles).
 */
export function verifyAccessCodeHash(code: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const normalized = code.trim().toUpperCase();
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = scryptSync(normalized, salt, keyBuf.length);
    if (keyBuf.length !== derivedBuf.length) return false;
    return timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}
