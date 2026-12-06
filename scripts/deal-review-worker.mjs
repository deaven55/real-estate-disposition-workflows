import { handleReview, requestConvex } from "./deal-review-core.mjs";

const text = (status, message) => new Response(message, {status, headers:{"Cache-Control":"no-store"}});
async function* bodyChunks(body) {
  if (!body) return;
  const decoder = new TextDecoder();
  for await (const bytes of body) yield decoder.decode(bytes, {stream:true});
  yield decoder.decode();
}

export default {
  async fetch(request, env, ctx) {
    if (!ctx.access) return text(403, "Private Cloudflare Access sign-in required.");
    const identity = await ctx.access.getIdentity().catch(() => null);
    const email = identity?.email?.toLowerCase();
    if (!email || email !== env.WHOLESTACK_OPERATOR_EMAIL?.trim().toLowerCase()) {
      return text(403, "Access denied.");
    }
    const url = new URL(request.url);
    const token = env.WHOLESTACK_REVIEW_TOKEN;
    if (url.origin !== env.WHOLESTACK_REVIEW_ORIGIN || !token || token.length < 32 ||
        !env.WHOLESTACK_REVIEW_CONVEX_URL) return text(503, "Private dashboard setup is incomplete.");
    if (request.method === "POST" && request.headers.get("Origin") !== url.origin) {
      return text(403, "Invalid dashboard request origin.");
    }
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token),
      {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("review-csrf:" + email));
    const csrf = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2,"0")).join("");
    const headers = new Headers();
    let status = 200;
    const response = {
      setHeader(name, value) { headers.set(name, value); },
      writeHead(code, values = {}) {
        status = code;
        for (const [name, value] of Object.entries(values)) headers.set(name, value);
        return this;
      },
      end(body) { return new Response(body ?? null, {status, headers}); },
    };
    return handleReview({
      method:request.method, url:url.pathname + url.search,
      headers:{...Object.fromEntries(request.headers), host:url.host},
      [Symbol.asyncIterator]:() => bodyChunks(request.body),
    }, response, {
      host:url.host, allowedHosts:new Set([url.host]), allowedOrigins:new Set([url.origin]), csrf,
      convex:(name, args) => requestConvex(name, args, env.WHOLESTACK_REVIEW_CONVEX_URL, token),
      buyerRoster:async () => {
        const roster = env.WHOLESTACK_BUYER_ROSTER;
        return roster ? JSON.parse(roster) : null;
      },
      countySales:async () => {
        const data = await env.COUNTY_SALES?.get("catawba-sales", "json");
        if (!Array.isArray(data)) throw new Error("Missing county index");
        return data;
      },
    });
  },
};
