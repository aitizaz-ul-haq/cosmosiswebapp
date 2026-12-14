import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const value = process.env.STORAGE_ENCRYPTION_KEY || "";
  const key = /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, "hex")
    : /^[A-Za-z0-9+/]{43}=$/.test(value) ? Buffer.from(value, "base64") : null;
  if (!key || key.length !== 32) throw new Error("STORAGE_ENCRYPTION_KEY must contain a private 32-byte base64 or hexadecimal key.");
  return key;
}

const context = ({ companyId, storageConnectionId }) => {
  if (!/^[a-f\d]{24}$/i.test(String(companyId || "")) || !/^[a-f\d]{24}$/i.test(String(storageConnectionId || ""))) {
    throw new Error("A verified company and storage connection are required for credential encryption.");
  }
  return Buffer.from(`cosmosis-drive:v1:${String(companyId).toLowerCase()}:${String(storageConnectionId).toLowerCase()}`);
};

export function encryptStorageRefreshToken(token, binding) {
  if (typeof token !== "string" || !token.trim() || token.length > 16384) throw new Error("Invalid storage credential.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(context(binding));
  const data = Buffer.concat([cipher.update(token.trim(), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

export function decryptStorageRefreshToken(payload, binding) {
  try {
    const parts = String(payload || "").split(".");
    if (parts.length !== 4 || parts[0] !== "v1") throw new Error();
    const [, iv, tag, data] = parts.map((part, index) => index === 0 ? part : Buffer.from(part, "base64"));
    if (iv.length !== 12 || tag.length !== 16 || !data.length) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAAD(context(binding));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("The company's protected storage credential could not be decrypted. Check the server encryption configuration.");
  }
}
