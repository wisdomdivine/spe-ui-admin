export interface GuestCommissionFields {
  electoral_commission_name?: string | null;
  email_sender_name?: string | null;
  organization_name?: string | null;
  faculty_name?: string | null;
}

/**
 * Resolve the guest electoral commission name used inside email headings and
 * signatures, independent of the inbox sender display name (e.g. SEMS).
 */
export function resolveGuestCommissionName(profile?: GuestCommissionFields | null): string {
  const commission = profile?.electoral_commission_name?.trim() || "";
  if (commission) return commission;

  const sender = profile?.email_sender_name?.trim() || "";
  if (sender && sender.toLowerCase() !== "sems") return sender;

  const org = profile?.organization_name?.trim() || "";
  if (org && org.toLowerCase() !== "guest electoral session") return org;

  const faculty = profile?.faculty_name?.trim() || "";
  if (faculty && faculty.toLowerCase() !== "guest session") return faculty;

  return sender || "SEMS";
}
