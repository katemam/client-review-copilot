import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifyToken } from "./session-token";
import { UserFacingError } from "./errors";

/** Returns the verified workspace id of the current visitor. */
export async function currentWorkspace(): Promise<string> {
  const jar = await cookies();
  const id = await verifyToken(jar.get(SESSION_COOKIE)?.value);
  if (!id) throw new UserFacingError("Your demo session has expired. Reload the page to start a new one.");
  return id;
}
