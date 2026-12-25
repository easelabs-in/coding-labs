// A fast password check, so the public demo can sign in on the free Workers plan.
// Safe only because `pnpm demo seed` makes long random passwords and nobody can
// change them. Never use this for passwords that people choose.
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

const digest = async (salt: string, password: string) =>
  hex(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(salt + password),
    ),
  );

export async function hashDemoPassword(password: string) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `sha256:${salt}:${await digest(salt, password)}`;
}

export async function verifyDemoPassword(data: {
  hash: string;
  password: string;
}) {
  const [kind, salt, key] = data.hash.split(":");
  if (kind !== "sha256" || !salt || key?.length !== 64) return false;
  // Compares every character, so timing does not show where they differ.
  const actual = await digest(salt, data.password);
  let difference = 0;
  for (let i = 0; i < 64; i++)
    difference |= actual.charCodeAt(i) ^ key.charCodeAt(i);
  return difference === 0;
}
