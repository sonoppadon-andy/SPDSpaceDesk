// A Microsoft (Azure) identity can be linked to a Supabase user that was created first by the Admin API.
// In that case the session's app_metadata.provider can still say "email", so check every linked provider.
// Staff access is still decided by staff_roles.user_id, so this does not widen who can act as staff.
export function isAzureUser(user) {
  if (!user) return false;
  const providers = user.app_metadata?.providers || [];
  const identities = user.identities || [];
  return user.app_metadata?.provider === "azure"
    || providers.includes("azure")
    || identities.some((i) => i.provider === "azure");
}
