import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { accessResponse, decideAccess, withPrivateHeaders, freshPageRequest } from "../lib/access-policy";
import { runDueJobs } from "../lib/server/unified";
import { seedReviewReference } from "../lib/server/review-reference";
import { resumeTutorRequests } from "../lib/server/unified/tutor-driver";
import { resumeApplicationResearch } from "../lib/server/unified/application-research-driver";
import { resumeStudentChats } from "../lib/server/unified/student-chat-driver";

const worker = {
  // Background jobs of the unified workspace (2026-11-12). Not a web route: no request reaches it, so it returns no
  // content and needs no identity; each job carries its owner. Fired by the platform cron, or locally by
  // scripts/job-ticker.mjs through the dev server's loopback trigger endpoint.
  async scheduled(controller: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    const db = (env as any).DB;
    if (!db) return;
    const run = runDueJobs(db, env as any, { workerId: "cron-" + Math.floor(controller.scheduledTime / 1000), budgetMs: 25_000 });
    ctx.waitUntil(run);
    await run;
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    // Owner-only: every page and API request is checked here, on the server,
    // before any handler runs. See lib/access-policy.ts.
    const url = new URL(request.url);
    const access = {
      pathname: url.pathname,
      search: url.search,
      method: request.method,
      userId: request.headers.get("oai-authenticated-user-id"),
      email: request.headers.get("oai-authenticated-user-email"),
      allowedAccounts: env.ISLAND_ALLOWED_ACCOUNTS,
      dev: Boolean(import.meta.env.DEV),
    };
    const refused = accessResponse(decideAccess(access), access);
    if (refused) return refused;

    if (env.DB && request.method === "GET" && (
      url.pathname === "/api/v2/ref/stats" || url.pathname === "/api/v2/ref/search" ||
      url.pathname === "/api/v2/ref/coverage" || url.pathname.startsWith("/api/v2/ref/coverage/") ||
      url.pathname.startsWith("/api/v2/ref/items/")
    )) {
      await seedReviewReference(env.DB);
    }

    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    let response = await runWithConnectorBinding(binding, () => handler.fetch(freshPageRequest(request), env, ctx));
    if (env.DB) await resumeTutorRequests(request, response, env.DB, env as any, ctx);
    if (env.DB) await resumeApplicationResearch(request, response, env.DB, env as any, ctx);
    if (env.DB) response = await resumeStudentChats(request, response, env.DB, env as any, ctx, undefined, () => runWithConnectorBinding(binding, () => handler.fetch(freshPageRequest(request), env, ctx)));
    return withPrivateHeaders(response);
  },
};

export default worker;
