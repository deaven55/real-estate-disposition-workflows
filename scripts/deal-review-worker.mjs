import { handleReview, requestConvex } from "./deal-review-core.mjs";

const text = (status, message) => new Response(message, {status, headers:{"Cache-Control":"no-store"}});
async function* bodyChunks(body) {
  if (!body) return;
  const decoder = new TextDecoder();
  for await (const bytes of body) yield decoder.decode(bytes, {stream:true});
  yield decoder.decode();
}

function openResearchInbox(database) {
  return {
    async list() {
      const {results} = await database.prepare(`
        SELECT id, address, city, state, zip, property_type, asking_price, source_url, notes, status
        FROM research_leads
        ORDER BY (status = 'archived'), updated_at DESC, id DESC
        LIMIT 100
      `).all();
      return results;
    },
    async find(id) {
      return database.prepare(
        "SELECT state, zip, property_type, asking_price FROM research_leads WHERE id = ?"
      ).bind(id).first();
    },
    async save(lead) {
      const {meta} = await database.prepare(`
        INSERT INTO research_leads (address, address_key, city, state, zip, property_type, asking_price,
          source_url, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(state, zip, address_key) DO NOTHING
      `).bind(lead.address, lead.addressKey, lead.city, lead.state, lead.zip, lead.kind, lead.ask,
        lead.source, lead.notes, Date.now()).run();
      return meta.changes === 1;
    },
    async updateStatus(id, previous, status) {
      const {meta} = await database.prepare(`
        UPDATE research_leads SET status = ?, updated_at = ? WHERE id = ? AND status = ?
      `).bind(status, Date.now(), id, previous).run();
      return meta.changes === 1;
    },
  };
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
      research:env.RESEARCH_DB ? openResearchInbox(env.RESEARCH_DB) : null,
      screenResearch:env.DEAL_AI ? async (lead) => {
        const result = await env.DEAL_AI.run("@cf/meta/llama-3.1-8b-instruct-fp8-fast", {
          messages:[
            {role:"system", content:"You are the Draven Real Estate research assistant. Give a brief preliminary wholesaling review using only the facts supplied. Use three short paragraphs: Known facts, Missing evidence, Next checks. Flag the local transaction or disclosure check. For land consider recorded access, zoning, usable acreage, utilities and comparable sales; for houses consider condition, finished area, repairs, and comparable closed sales. A $10,000 assignment fee is a target; explain what still needs to be known to assess it. Never make up a valuation, repair budget, title or legal conclusion, seller motivation, buyer fit or offer price. The operator alone approves deals and signs contracts. You cannot take actions."},
            {role:"user", content:JSON.stringify(lead)},
          ],
          max_tokens:320,
          temperature:0.15,
        });
        return typeof result.response === "string" ? result.response.trim().slice(0, 2400) : null;
      } : null,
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
