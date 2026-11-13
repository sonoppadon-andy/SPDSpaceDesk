// Central place to read environment variables. Throws early if a required value is missing.
export function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable: ${name}`);
  return v;
}
