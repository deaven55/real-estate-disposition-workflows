import { handleReview, requestConvex } from "./deal-review-core.mjs";
import { readFile } from "node:fs/promises";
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
async function convex(name, args) {
  const serviceUrl = process.env.WHOLESTACK_REVIEW_CONVEX_URL;
  const token = process.env.WHOLESTACK_REVIEW_TOKEN;
  if (serviceUrl || token) {
    return requestConvex(name, args, serviceUrl, token);
  }
  const { stdout } = await run("node_modules/.bin/convex", ["run", name, JSON.stringify(args)], {
    timeout: 15000, maxBuffer: 1024 * 1024,
  });
  return JSON.parse(stdout);
}

const countySalesPath = process.env.WHOLESTACK_COUNTY_SALES || (remoteOrigin
  ? new URL("../../.wholestack-data/catawba-sales.json", import.meta.url)
  : "/tmp/wholestack-catawba-index.json");
const countySales = async () => JSON.parse(await readFile(countySalesPath, "utf8"));
// The private roster contains name, zips, propertyTypes, maxPrice, optional minPrice,
// and explicit cashVerified and contactAllowed flags. Keep it outside the repository.
const buyerRoster = async () => process.env.WHOLESTACK_BUYER_ROSTER
  ? JSON.parse(await readFile(process.env.WHOLESTACK_BUYER_ROSTER, "utf8"))
  : null;
const server = createServer((request, response) => handleReview(request, response, {host, allowedHosts, allowedOrigins, remoteOrigin, csrf, convex, countySales, buyerRoster}));
server.listen(4173, "127.0.0.1", () => console.log("WholeStack review: http://" + host));
