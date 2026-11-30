import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
const http = httpRouter();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const isAuthorized = (request: Request) => {
  const token = process.env.DISPOSITION_STAGING_TOKEN;
  return Boolean(token && request.headers.get("Authorization") === "Bearer " + token);
};
http.route({ path: "/health", method: "GET", handler: httpAction(async () => json({ ok: true, service: "disposition-staging" })) });
http.route({ path: "/createDeal", method: "POST", handler: httpAction(async (ctx, request) => {
  if (!isAuthorized(request)) return json({ success: false, error: "Unauthorized" }, 401);
  try {
    const deal = await request.json();
    const data = await ctx.runMutation(internal.staging.createDeal, deal);
    return json({ success: true, data });
  } catch {
    return json({ success: false, error: "Deal could not be staged" }, 400);
  }
}) });
http.route({
  path: "/getDeal",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!isAuthorized(request)) {
      return json({ success: false, error: "Unauthorized" }, 401);
    }

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !("dealId" in body) ||
        typeof body.dealId !== "string" || !body.dealId.trim()) {
      return json({ success: false, error: "A dealId is required" }, 400);
    }

    const data = await ctx.runQuery(internal.staging.getDeal, { dealId: body.dealId });
    if (!data) return json({ success: false, error: "Staged deal not found" }, 404);
    return json({ success: true, data });
  }),
});
http.route({
  path: "/getMissedDealsByMarket",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!isAuthorized(request)) return json({ success: false, error: "Unauthorized" }, 401);
    try {
      const data = await ctx.runQuery(internal.staging.getMissedDealsByMarket, await request.json());
      if (!data) return json({ success: false, error: "Invalid priority query" }, 400);
      return json({ success: true, data });
    } catch {
      return json({ success: false, error: "Priority query failed" }, 400);
    }
  }),
});

http.route({
  path: "/createDistribution",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!isAuthorized(request)) return json({ success: false, error: "Unauthorized" }, 401);
    try {
      const result = await ctx.runMutation(internal.staging.createDistribution, await request.json());
      if (result.outcome === "missing_deal") {
        return json({ success: false, error: "Staged deal not found" }, 404);
      }
      if (result.outcome === "invalid") {
        return json({ success: false, error: "Invalid staging distribution" }, 400);
      }
      return json({ success: true, data: { _id: result.id } });
    } catch {
      return json({ success: false, error: "Distribution could not be staged" }, 400);
    }
  }),
});
http.route({
  path: "/lead-discovery/catawba",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.WHOLESTACK_LEAD_INGEST_TOKEN;
    if (!secret || secret.length < 32) return json({error:"Lead import unavailable"}, 503);
    if (request.headers.get("Authorization") !== "Bearer " + secret) {
      return json({error:"Unauthorized"}, 401);
    }
    try {
      return json(await ctx.runMutation(internal.leadDiscovery.replaceCatawba, await request.json()));
    } catch {
      return json({error:"Could not store county snapshot"}, 400);
    }
  }),
});
http.route({
  path: "/lead-discovery/gaston",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.WHOLESTACK_LEAD_INGEST_TOKEN;
    if (!secret || secret.length < 32) return json({error:"Lead import unavailable"}, 503);
    if (request.headers.get("Authorization") !== "Bearer " + secret) {
      return json({error:"Unauthorized"}, 401);
    }
    try {
      return json(await ctx.runMutation(internal.leadDiscovery.replaceGaston, await request.json()));
    } catch {
      return json({error:"Could not store county snapshot"}, 400);
    }
  }),
});
const dashboardAction = httpAction(async (ctx, request) => {
  const secret = process.env.WHOLESTACK_REVIEW_TOKEN;
  if (!secret || secret.length < 32) return json({error:"Dashboard service unavailable"}, 503);
  const provided = request.headers.get("Authorization") || "";
  const expected = "Bearer " + secret;
  if (provided.length !== expected.length) return json({error:"Unauthorized"}, 401);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  if (difference !== 0) return json({error:"Unauthorized"}, 401);
  const path = new URL(request.url).pathname;
  if (path === "/dashboard/discovered-leads/gaston") {
    return json({data:await ctx.runQuery(internal.leadDiscovery.gaston, {})});
  }
  if (path === "/dashboard/discovered-leads") {
    return json({data:await ctx.runQuery(internal.leadDiscovery.catawba, {})});
  }
  if (path === "/dashboard/list") {
    return json({data:await ctx.runQuery(internal.staging.listReviewDeals, {})});
  }
  try {
    const body = await request.json();
    if (path === "/dashboard/approve") {
      return json({data:await ctx.runMutation(internal.staging.approveDeal, {dealId:body.dealId})});
    }
    if (path === "/dashboard/intake") {
      return json({data:await ctx.runMutation(internal.staging.createDeal, {
        ...body, source_type:"dashboard-manual", deal_score:0,
      })});
    }
    return json({error:"Unknown operation"}, 404);
  } catch {
    return json({error:"Could not complete dashboard operation"}, 400);
  }
});
for (const path of ["/dashboard/list", "/dashboard/approve", "/dashboard/intake", "/dashboard/discovered-leads", "/dashboard/discovered-leads/gaston"]) {
  http.route({path, method:"POST", handler:dashboardAction});
}

export default http;
