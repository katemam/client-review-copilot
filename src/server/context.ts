import "server-only";
import { env } from "./env";
import { repository } from "./repo";
import { currentWorkspace } from "./session";

export async function requestContext() {
  return { repo: repository(), workspaceId: await currentWorkspace(), today: env.demoAsOf };
}
