import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";

const run = promisify(execFile);
const host = "127.0.0.1:4173";
const remoteOrigin = process.env.WHOLESTACK_PRIVATE_CODESPACE === "1"
  ? `https://${process.env.CODESPACE_NAME}-4173.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`
  : null;
if (remoteOrigin && (!process.env.CODESPACE_NAME || !process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN)) {
  throw new Error("Private Codespaces mode requires the Codespaces forwarding environment");
}
const allowedHosts = new Set([host, ...(remoteOrigin ? [new URL(remoteOrigin).host, "localhost:4173"] : [])]);
const allowedOrigins = new Set(["http://" + host, ...(remoteOrigin ? [remoteOrigin] : [])]);
const csrf = randomBytes(32).toString("hex");
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const escape = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

async function convex(name, args) {
  const { stdout } = await run("node_modules/.bin/convex", ["run", name, JSON.stringify(args)], {
    timeout: 15000, maxBuffer: 1024 * 1024,
  });
  return JSON.parse(stdout);
}

function page(deals, message) {
  const rows = deals.map((deal) => `<tr>
    <th scope="row">${escape(deal.address)}</th><td>${currency.format(deal.askingPrice)}</td>
    <td>${currency.format(deal.arv)}</td><td>${escape(deal.score)}</td>
    <td>${deal.active ? "Approved" : `<form method="post" action="/approve">
      <input type="hidden" name="csrf" value="${csrf}">
      <button name="dealId" value="${escape(deal.id)}" aria-label="Approve ${escape(deal.address)}">Approve</button>
    </form>`}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Staged Deals | WholeStack</title>
  <style>
    body{margin:0;background:#f4f5f9;color:#1f2437;font:16px system-ui,sans-serif}
    main{max-width:68rem;margin:auto;padding:clamp(1rem,5vw,4rem)}
    h1{font-size:clamp(1.8rem,6vw,3rem);margin:.4rem 0 1rem}
    .table{overflow:auto;background:white;border:1px solid #dce0eb;border-radius:.8rem}
    table{border-collapse:collapse;width:100%;text-align:left}
    th,td{padding:1rem;border-bottom:1px solid #e5e8f0}
    thead{background:#eceaf8}td{white-space:nowrap}
    button{background:#4e3188;color:white;border:0;border-radius:.4rem;padding:.65rem 1rem;font:inherit;cursor:pointer}
    :focus-visible{outline:3px solid #26114e;outline-offset:3px}
  </style>
  <main><header><strong>WholeStack</strong><h1>Staged Deals</h1></header>
  <p>Review the 100 most recent deals. Approval makes a deal eligible for distribution.</p>
  <details><summary>Manual buyer outreach on iPhone</summary>
    <p>For an approved deal, open <strong>WholeStack Test SMS</strong> in Shortcuts. Enter one buyer's number and review your message before continuing. Replies appear in Messages.</p>
    <label for="buyer-message">Copy and edit this message</label>
    <p><textarea id="buyer-message" rows="4" readonly style="box-sizing:border-box;width:100%;font:inherit">Hi [First name], it's Robert. I have a property in [City] at [Asking price]. Would you like the details?</textarea></p>
  </details>
  ${message ? `<p role="status">${escape(message)}</p>` : ""}
  <div class="table" tabindex="0" aria-label="Deal review table"><table><thead><tr>
  <th>Property</th><th>Asking price</th><th>ARV</th><th>Score</th><th>Approval</th>
  </tr></thead><tbody>${rows || '<tr><td colspan="5">No deals available.</td></tr>'}</tbody></table></div>
  ${deals.some((deal) => deal.active) ? `<details><summary>Buyer message drafts for approved deals</summary>
    ${deals.filter((deal) => deal.active).map((deal) => `<p><label><strong>${escape(deal.address)}</strong><br>
      <textarea rows="3" readonly style="box-sizing:border-box;width:100%;font:inherit">Hi [First name], it's Robert. I have a property at ${escape(deal.address)} listed at ${currency.format(deal.askingPrice)}. Would you like the details?</textarea></label></p>`).join("")}
  </details>` : ""}</main></html>`;
}

const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  if (!allowedHosts.has(request.headers.host)) return response.writeHead(403).end("Invalid review host");
  const url = new URL(request.url, "http://" + host);
  try {
    if (request.method === "GET" && url.pathname === "/") {
      const deals = await convex("staging:listReviewDeals", {});
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end(page(deals, url.searchParams.has("approved") ? "Deal approved." : ""));
    }
    if (request.method === "POST" && url.pathname === "/approve") {
      const origin = request.headers.origin;
      const sameOriginNavigation = request.headers["sec-fetch-site"] === "same-origin";
      if (request.headers["sec-fetch-site"] === "cross-site" ||
          (origin !== undefined && !allowedOrigins.has(origin) && !(remoteOrigin && sameOriginNavigation))) {
        return response.writeHead(403).end("Invalid approval origin");
      }
      if (!request.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")) {
        return response.writeHead(415).end("Invalid approval form content type");
      }
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 2048) return response.writeHead(413).end();
      }
      const form = new URLSearchParams(body);
      if (form.get("csrf") !== csrf) return response.writeHead(403).end("Approval form expired. Reload the queue and retry.");
      const dealId = form.get("dealId");
      if (!dealId || !/^[a-z0-9]{20,64}$/.test(dealId)) return response.writeHead(400).end("Invalid deal ID");
      await convex("staging:approveDeal", { dealId });
      return response.writeHead(303, { Location: "/?approved=1" }).end();
    }
    response.writeHead(404).end();
  } catch {
    response.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }).end("Convex could not complete the request. Return to Staged Deals and retry.");
  }
});
server.listen(4173, "127.0.0.1", () => console.log("WholeStack review: http://" + host));
