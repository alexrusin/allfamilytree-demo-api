import type { Request } from "express";

// There is NO AUTH in this demo. The tenant is whatever the caller claims in
// the x-account-id header. A real app would derive this from a verified
// session or token — never from a client-supplied header.
export function accountIdFrom(req: Request): string {
  const accountId = req.header("x-account-id");
  if (!accountId) throw new Error("Missing x-account-id header");
  return accountId;
}
