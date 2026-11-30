export async function requestConvex(name, args, serviceUrl, token) {
    const routes = {"staging:listReviewDeals":"/dashboard/list", "staging:approveDeal":"/dashboard/approve",
      "staging:createDeal":"/dashboard/intake", "leadDiscovery:catawba":"/dashboard/discovered-leads", "leadDiscovery:gaston":"/dashboard/discovered-leads/gaston"};
    if (!serviceUrl || !token || !routes[name]) throw new Error("Hosted review service is not configured");
    const endpoint = new URL(routes[name], serviceUrl);
    if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".convex.site")) {
      throw new Error("Invalid Convex review service URL");
    }
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
      headers: {"Authorization":"Bearer " + token, "Content-Type":"application/json"},
      body: JSON.stringify(args),
    });
    if (!response.ok) throw new Error("Convex review request failed");
    return (await response.json()).data;
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const escape = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

function page(deals, message, nonce, csrf, catawba, gaston) {
  const today = new Intl.DateTimeFormat("en-CA", {timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
  function renderNotices(discovery, name, source) {
    const notices = (discovery?.records ?? []).filter(row => row.auctionDate >= today)
      .sort((a, b) => a.auctionDate.localeCompare(b.auctionDate));
    const leadRows = notices.map(row => `<li><strong>${escape(row.address)}</strong><br>
      Auction ${escape(row.auctionDate)} · Starting bid ${escape(row.startingBid || "unpublished")} · Parcel ${escape(row.parcel)} · Case ${escape(row.caseNumber)}</li>`).join("");
    const staleDiscovery = discovery && Date.now() - discovery.checkedAt > 30 * 60 * 60 * 1000;
    const leadStatus = discovery
      ? "Last checked " + new Date(discovery.checkedAt).toLocaleString("en-US", {timeZone:"America/New_York", timeZoneName:"short"})
      : "The last successful source check is unavailable.";
    return `  <details open><summary>Needs Review · ${name} tax foreclosure notices (${notices.length})</summary>
    <p role="status">${escape(leadStatus)}${staleDiscovery ? " · The daily check is overdue." : ""}</p>
    <p>Review the county notice and parcel before pursuing a property. Starting bids are auction figures.</p>
    <p><a href="${source}">County source</a></p>
    ${leadRows ? `<ul>${leadRows}</ul>` : discovery ? "<p>No upcoming notices in the last successful check.</p>" : ""}
  </details>`;
  }
  const catawbaNotices = renderNotices(catawba, "Catawba", "https://www.catawbacountync.gov/county-services/tax/online-search/search-foreclosure-sales/");
  const gastonNotices = renderNotices(gaston, "Gaston", "https://www.gastongov.com/669/Tax-Foreclosure-Sales");
  const rows = deals.map((deal) => `<tr data-property-type="${escape(deal.propertyType ?? "")}" data-deal-id="${escape(deal.id)}" data-approval="${deal.active ? "approved" : "staged"}" data-score="${escape(deal.score ?? "")}" data-asking="${escape(deal.askingPrice)}">
    <th scope="row">${escape(deal.address)}<br><small>${escape(deal.propertyType ?? "")}</small><br><button type="button" class="screen-deal" data-price="${escape(deal.askingPrice)}" data-arv="${escape(deal.arv)}" data-repairs="${escape(deal.repairEstimate ?? "")}" aria-label="Screen ${escape(deal.address)}" disabled>Screen deal</button></th><td data-label="Asking price">${currency.format(deal.askingPrice)}</td>
    <td data-label="ARV">${currency.format(deal.arv)}</td><td data-label="Score">${escape(deal.score ?? "Unscored")}</td>
    <td data-label="Approval">${deal.active ? "Approved" : `<form method="post" action="/approve">
      <input type="hidden" name="csrf" value="${csrf}">
      <button name="dealId" value="${escape(deal.id)}" aria-label="Approve ${escape(deal.address)}">Approve</button>
    </form>`}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>DRAVEN Real Estate | WholeStack</title>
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
    tr[hidden]{display:none}
    textarea{box-sizing:border-box;width:100%;font:inherit;margin:.5rem 0;min-height:5rem}
    .draft{margin:1rem 0;padding:1rem;background:white;border:1px solid #dce0eb;border-radius:.8rem}
    @media(max-width:600px){
      thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
      table,tbody,tr{display:block}
      tr{padding:.65rem;border-bottom:1px solid #dce0eb}
      td,th{display:block;border:0;padding:.4rem;white-space:normal}
      td[data-label]{display:flex;align-items:center;justify-content:space-between;gap:1rem}
      td[data-label]::before{content:attr(data-label);font-weight:600}
    }
  </style>
  <main><header><strong>WholeStack</strong><h1>DRAVEN Real Estate</h1></header>
  <p>Review discovered leads and your staged deals.</p>
  ${catawbaNotices}
  ${gastonNotices}
  <details><summary>Catawba County sale candidates</summary>
    <form id="comp-search" class="draft">
      <label>Comp ZIP <input name="zip" required pattern="[0-9]{5}" inputmode="numeric"></label>
      <label>County building value <select name="kind"><option value="land">No building value</option><option value="improved">Has building value</option></select></label>
      <button type="submit" disabled>Find county sales</button>
      <p>Recent transfers marked valid by the county. Check location, condition, and use before treating a sale as a comp.</p>
      <p role="status" id="comp-search-result"></p>
      <ul id="comp-search-list"></ul>
    </form>
  </details>
  <details><summary>North Carolina parcel lookup</summary>
    <form id="parcel-form" class="draft">
      <label>County parcel ID <input name="parcel" required pattern="[0-9]{6,20}" inputmode="numeric"></label>
      <button type="submit" disabled>Look up parcel</button>
      <p role="status" id="parcel-result"></p>
      <small>Uses NC OneMap county records. Assessed value and last transfer date are research inputs.</small>
    </form>
  </details>
  <details><summary>Add a deal</summary>
    <form class="draft" method="post" action="/intake">
      <input type="hidden" name="csrf" value="${csrf}">
      <p><label>Street address <input name="street" required maxlength="200"></label></p>
      <p><label>City <input name="city" required maxlength="80"></label></p>
      <p><label>State <input name="state" required minlength="2" maxlength="2" pattern="[A-Za-z]{2}" value="NC"></label></p>
      <p><label>ZIP <input name="zip" required pattern="[0-9]{5}" inputmode="numeric"></label></p>
      <p><label>Property type <select name="kind"><option>SFR</option><option>Duplex</option><option>Multi</option><option>Land</option></select></label></p>
      <p><label>Seller asking price ($) <input name="ask" required type="number" min="1" step="any"></label></p>
      <p><label>Estimated resale value ($) <input name="arv" required type="number" min="1" step="any"></label></p>
      <p><label>Estimated repairs ($) <input name="repair" required type="number" min="0" step="any"></label></p>
      <button type="submit">Stage deal</button>
      <button id="screen-intake" type="button" disabled>Screen before saving</button>
      <p>Manual entries start unscored. An existing address keeps its saved record.</p>
    </form>
  </details>
  <details><summary>Private sale proceeds calculator</summary>
    <form id="sale-calc" class="draft" method="post" action="/local-calculator">
      <p><label>Expected sale price ($) <input name="price" type="number" required min="1" step="any" inputmode="decimal"></label></p>
      <p><label>Selling costs (%) <input name="rate" type="number" required min="0" max="100" step="any" value="7" inputmode="decimal"></label></p>
      <p><label>Repairs you plan to pay for ($) <input name="repairs" type="number" required min="0" step="any" value="0" inputmode="decimal"></label></p>
      <fieldset>
        <legend>Vacant land costs (optional)</legend>
        <details>
          <summary>Land due-diligence checklist</summary>
          <p>Checklist progress for saved parcels is stored on this browser. Checks for unsaved leads are temporary.</p>
          <p><label><input type="checkbox" data-land-check="parcel"> Parcel ID, acreage, and boundaries checked</label></p>
          <p><label><input type="checkbox" data-land-check="zoning"> Zoning and intended use checked</label></p>
          <p><label><input type="checkbox" data-land-check="access"> Legal access, frontage, and easements checked</label></p>
          <p><label><input type="checkbox" data-land-check="utilities"> Utilities and well or septic feasibility checked</label></p>
          <p><label><input type="checkbox" data-land-check="terrain"> Floodplain, drainage, and terrain checked</label></p>
          <p><label><input type="checkbox" data-land-check="comps"> Comparable closed land sales reviewed</label></p>
        </details>
        <details>
          <summary>Land comparable sales</summary>
          <p><label>Subject parcel acres <input name="subjectAcres" type="number" min="0" step="any" inputmode="decimal"></label></p>
          <fieldset><legend>Closed sale 1</legend>
            <label>Sale price ($) <input name="compPrice1" type="number" min="0" step="any" inputmode="decimal"></label>
            <label>Acres <input name="compAcres1" type="number" min="0" step="any" inputmode="decimal"></label>
          </fieldset>
          <fieldset><legend>Closed sale 2</legend>
            <label>Sale price ($) <input name="compPrice2" type="number" min="0" step="any" inputmode="decimal"></label>
            <label>Acres <input name="compAcres2" type="number" min="0" step="any" inputmode="decimal"></label>
          </fieldset>
          <fieldset><legend>Closed sale 3</legend>
            <label>Sale price ($) <input name="compPrice3" type="number" min="0" step="any" inputmode="decimal"></label>
            <label>Acres <input name="compAcres3" type="number" min="0" step="any" inputmode="decimal"></label>
          </fieldset>
          <p><button id="land-comp-estimate" type="button" disabled>Estimate from land comps</button></p>
          <p id="land-comp-result" role="status"></p>
          <small>Uses the median price per acre from the sales you enter. Compare zoning, access, utilities, and buildability before relying on the estimate.</small>
        </details>
        <p><label>Survey and due diligence ($) <input name="survey" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <p><label>Utilities, access, and site work ($) <input name="site" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <small>Enter only costs you expect to pay. Keep costs already entered under repairs out of these fields. Blank fields count as zero.</small>
      </fieldset>
      <p><label>Mortgage payoff ($, optional) <input name="payoff" type="number" min="0" step="any" inputmode="decimal"></label></p>
      <fieldset>
        <legend>Investor offer limit (optional)</legend>
        <p><label>Buyer’s target profit ($) <input name="profit" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <p><label>Buyer’s acquisition, holding, and financing costs ($) <input name="buyerCosts" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <p><label>Seller’s asking price ($) <input name="asking" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <p><label>Target assignment fee ($) <input name="assignment" type="number" min="0" step="any" inputmode="decimal"></label></p>
        <small>For this calculation, use the expected resale price and expected resale costs above. Blank costs and fee are treated as zero.</small>
      </fieldset>
      <button id="sale-submit" type="submit" disabled>Calculate proceeds</button>
      <p role="status" id="sale-result"></p>
      <small>Figures are planning estimates. Calculations stay in this page.</small>
    </form>
  </details>
  <p>Edit and copy an approved deal’s draft, then paste it into <strong>WholeStack Test SMS</strong> on your iPhone. Enter one recipient yourself and review before sending.</p>
  ${message ? `<p role="status">${escape(message)}</p>` : ""}
  <div class="draft">
    <label>Find a property <input id="deal-search" type="search" placeholder="Street, city, or ZIP"></label>
    <label>Approval status <select id="deal-status"><option value="">All</option><option value="staged">Awaiting approval</option><option value="approved">Approved</option></select></label>
    <label>Filter property type <select id="deal-kind"><option value="">All properties</option><option value="land">Land</option><option value="other">Homes and other properties</option></select></label>
    <label>Sort deals <select id="deal-sort"><option value="recent">Newest first</option><option value="score">Highest score</option><option value="asking">Lowest asking price</option></select></label>
    <button id="export-deals" type="button" disabled>Download filtered CSV</button>
    <p id="deal-count" role="status"></p>
  </div>
  <div class="table" tabindex="0" aria-label="Deal review table"><table><thead><tr>
  <th>Property</th><th>Asking price</th><th>ARV</th><th>Score</th><th>Approval</th>
  </tr></thead><tbody>${rows || '<tr><td colspan="5">No deals available.</td></tr>'}</tbody></table></div>
  ${deals.some((deal) => deal.active) ? `<details><summary>Buyer message drafts for approved deals</summary>
    ${deals.filter((deal) => deal.active).map((deal) => `<article class="draft"><label><strong>${escape(deal.address)}</strong><br>
      <textarea rows="3">Hi [First name], it's Robert. I have a property at ${escape(deal.address)} listed at ${currency.format(deal.askingPrice)}. Would you like the details?</textarea></label><button type="button" data-copy-draft>Copy message</button> <span role="status"></span></article>`).join("")}
  </details>` : ""}</main>
  <script nonce="${nonce}">
    const search = document.querySelector("#deal-search");
    const approval = document.querySelector("#deal-status");
    const kind = document.querySelector("#deal-kind");
    const dealRows = [...document.querySelectorAll("tr[data-approval]")];
    function filterDeals() {
      const terms = search.value.toLowerCase().trim().split(/\\s+/);
      let count = 0;
      for (const row of dealRows) {
        const address = row.querySelector("th").firstChild.textContent.toLowerCase();
        row.hidden = !terms.every((term) => address.includes(term)) ||
          Boolean(approval.value && row.dataset.approval !== approval.value) ||
          Boolean(kind.value && (row.dataset.propertyType.toLowerCase() === "land") !== (kind.value === "land"));
        if (!row.hidden) count++;
      }
      document.querySelector("#deal-count").textContent = count + " of " + dealRows.length + " deals";
    }
    search.addEventListener("input", filterDeals);
    approval.addEventListener("change", filterDeals);
    kind.addEventListener("change", filterDeals);
    const sort = document.querySelector("#deal-sort");
    sort.addEventListener("change", () => {
      if (!dealRows.length) return;
      const sorted = [...dealRows];
      if (sort.value === "score") {
        const score = (row) => row.dataset.score === "" ? -1 : Number(row.dataset.score);
        sorted.sort((a, b) => score(b) - score(a));
      }
      if (sort.value === "asking") sorted.sort((a, b) => Number(a.dataset.asking) - Number(b.dataset.asking));
      const table = dealRows[0].parentElement;
      table.append(...sorted);
    });
    const exportDeals = document.querySelector("#export-deals");
    exportDeals.disabled = !dealRows.length;
    exportDeals.addEventListener("click", () => {
      const rows = [...document.querySelectorAll("tr[data-approval]:not([hidden])")];
      const ids = rows.map((row) => row.dataset.dealId).join(",");
      window.location.assign("/deals.csv?ids=" + encodeURIComponent(ids));
    });
    filterDeals();
    const compSearch = document.querySelector("#comp-search");
    const compStatus = document.querySelector("#comp-search-result");
    const compList = document.querySelector("#comp-search-list");
    const compButton = compSearch.querySelector("button");
    compButton.disabled = false;
    compSearch.addEventListener("submit", async (event) => {
      event.preventDefault();
      compButton.disabled = true;
      compList.replaceChildren();
      compStatus.textContent = "Finding county sales…";
      try {
        const response = await fetch("/county-sales?" + new URLSearchParams(new FormData(compSearch)));
        const rows = await response.json();
        if (!response.ok) throw new Error(rows.error);
        compStatus.textContent = rows.length ? rows.length + " recent candidate sales" : "No matching sales in the county index.";
        const dollars = new Intl.NumberFormat("en-US", {style:"currency",currency:"USD",maximumFractionDigits:0});
        for (const row of rows) {
          const item = document.createElement("li");
          item.textContent = (row.address && row.address !== "NULL" ? row.address : "Parcel " + row.parcel) +
            " · " + row.sold + " · " + dollars.format(row.price) + " · " + row.acres + " acres";
          compList.append(item);
        }
      } catch (error) {
        compStatus.textContent = error.message || "County sales unavailable.";
      } finally {
        compButton.disabled = false;
      }
    });
    const parcelForm = document.querySelector("#parcel-form");
    const parcelButton = parcelForm.querySelector("button");
    const parcelResult = document.querySelector("#parcel-result");
    parcelButton.disabled = false;
    parcelForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      parcelButton.disabled = true;
      parcelResult.textContent = "Looking up the parcel…";
      try {
        const id = new FormData(parcelForm).get("parcel");
        const response = await fetch("/parcel?pin=" + encodeURIComponent(id));
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        parcelResult.textContent = data.length ? data.map((p) => [
          p.siteadd, p.scity, p.cntyname, "Parcel " + p.parno,
          p.gisacres > 0 ? p.gisacres.toFixed(2) + " GIS acres" : "",
          p.parval > 0 ? "Reported parcel value: " + new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(p.parval) : "",
          p.saledate ? "Last recorded transfer: " + new Date(p.saledate).toISOString().slice(0,10) : "",
        ].filter(Boolean).join(" · ")).join(" | ") : "No parcel matched that ID.";
      } catch (error) {
        parcelResult.textContent = error.message || "Parcel lookup unavailable.";
      } finally {
        parcelButton.disabled = false;
      }
    });
    const sale = document.querySelector("#sale-calc");
    sale.addEventListener("submit", (event) => {
      event.preventDefault();
      const fields = new FormData(sale);
      const price = Number(fields.get("price"));
      const cost = price * Number(fields.get("rate")) / 100;
      const siteCosts = Number(fields.get("survey")) + Number(fields.get("site"));
      const beforePayoff = price - cost - Number(fields.get("repairs")) - siteCosts;
      const money = new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"});
      const after = fields.get("payoff") === "" ? "" :
        " After payoff: " + money.format(beforePayoff - Number(fields.get("payoff"))) + ".";
      document.querySelector("#sale-result").textContent =
        "Selling costs: " + money.format(cost) + (siteCosts ? ". Land costs: " + money.format(siteCosts) : "") + ". Before payoff: " + money.format(beforePayoff) + "." + after;
      if (fields.get("profit") !== "") {
        const buyerLimit = beforePayoff - Number(fields.get("profit")) - Number(fields.get("buyerCosts"));
        const contractLimit = buyerLimit - Number(fields.get("assignment"));
        document.querySelector("#sale-result").textContent += contractLimit < 0
          ? " No nonnegative seller contract price meets these inputs."
          : " Maximum buyer price: " + money.format(buyerLimit) +
            ". Maximum seller contract price: " + money.format(contractLimit) + ".";
        if (fields.get("asking") !== "") {
          const asking = Number(fields.get("asking"));
          const availableFee = buyerLimit - asking;
          const gap = contractLimit - asking;
          document.querySelector("#sale-result").textContent +=
            (availableFee < 0 ? " Asking price exceeds the buyer limit by " + money.format(-availableFee) + "."
              : " Maximum assignment fee at asking price: " + money.format(availableFee) + ".") +
            (gap < 0 ? " Asking price is " + money.format(-gap) + " above the target contract limit."
              : " Asking price leaves " + money.format(gap) + " above the target assignment fee.");
        }
      }
    });
    document.querySelector("#sale-submit").disabled = false;
    const landEstimate = document.querySelector("#land-comp-estimate");
    const landResult = document.querySelector("#land-comp-result");
    landEstimate.disabled = false;
    landEstimate.addEventListener("click", () => {
      const fields = new FormData(sale);
      const subject = Number(fields.get("subjectAcres"));
      const rates = [];
      for (let i = 1; i <= 3; i++) {
        const price = fields.get("compPrice" + i);
        const acres = fields.get("compAcres" + i);
        if (price === "" && acres === "") continue;
        const rate = Number(price) / Number(acres);
        if (!(Number(acres) > 0 && rate > 0 && Number.isFinite(rate))) {
          landResult.textContent = "Enter a positive sale price and acreage for each comp you use.";
          return;
        }
        rates.push(rate);
      }
      if (!rates.length || !(subject > 0 && Number.isFinite(subject))) {
        landResult.textContent = "Enter the subject acreage and at least one closed sale.";
        return;
      }
      rates.sort((a, b) => a - b);
      const mid = Math.floor(rates.length / 2);
      const median = rates.length % 2 ? rates[mid] : (rates[mid - 1] + rates[mid]) / 2;
      const estimate = Math.round(median * subject);
      if (!Number.isSafeInteger(estimate) || estimate < 1) {
        landResult.textContent = "The estimate is outside the supported range.";
        return;
      }
      const money = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0});
      sale.elements.namedItem("price").value = String(estimate);
      document.querySelector("#sale-result").textContent = "";
      landResult.textContent = "Loaded " + money.format(estimate) + " as the expected resale price, using " +
        money.format(median) + " per acre across " + rates.length + " closed sale(s).";
    });
    sale.addEventListener("reset", () => { landResult.textContent = ""; });
    const landChecks = [...sale.querySelectorAll("[data-land-check]")];
    let landStorageKey = null;
    function loadLandChecks(key) {
      landStorageKey = key;
      if (!key) return;
      try {
        const checked = JSON.parse(localStorage.getItem(key) || "[]");
        for (const box of landChecks) box.checked = checked.includes(box.dataset.landCheck);
      } catch {}
    }
    for (const box of landChecks) {
      box.addEventListener("change", () => {
        if (!landStorageKey) return;
        try {
          localStorage.setItem(landStorageKey, JSON.stringify(landChecks.filter((item) => item.checked)
            .map((item) => item.dataset.landCheck)));
        } catch {}
      });
    }
    const screenIntake = document.querySelector("#screen-intake");
    screenIntake.disabled = false;
    screenIntake.addEventListener("click", () => {
      const intake = screenIntake.closest("form");
      sale.reset();
      loadLandChecks(null);
      for (const [target, source] of [["price", "arv"], ["asking", "ask"], ["repairs", "repair"]]) {
        sale.elements.namedItem(target).value = intake.elements.namedItem(source).value;
      }
      sale.closest("details").open = true;
      document.querySelector("#sale-result").textContent = "Loaded figures from your draft lead. Calculate or adjust them here.";
      sale.elements.namedItem("price").focus();
    });
    for (const button of document.querySelectorAll(".screen-deal")) {
      button.disabled = false;
      button.addEventListener("click", () => {
        sale.reset();
        const row = button.closest("tr");
        loadLandChecks(row.dataset.propertyType.toLowerCase() === "land"
          ? "wholestack-land-review:" + row.dataset.dealId : null);
        sale.elements.namedItem("price").value = button.dataset.arv;
        sale.elements.namedItem("asking").value = button.dataset.price;
        const repairs = sale.elements.namedItem("repairs");
        repairs.value = button.dataset.repairs;
        document.querySelector("#sale-result").textContent = repairs.value === ""
          ? "Loaded ARV and asking price. Enter the repair estimate to calculate."
          : "Loaded ARV, asking price, and the saved repair estimate. Review the numbers before calculating.";
        sale.closest("details").open = true;
        repairs.focus();
      });
    }
    for (const button of document.querySelectorAll("[data-copy-draft]")) {
      button.addEventListener("click", async () => {
        const draft = button.closest(".draft");
        const message = draft.querySelector("textarea");
        const status = draft.querySelector("[role=status]");
        try {
          await navigator.clipboard.writeText(message.value);
          status.textContent = "Copied";
        } catch {
          message.focus();
          message.select();
          status.textContent = "Use your device’s Copy action.";
        }
      });
    }
  </script></html>`;
}

export async function handleReview(request, response, {host, allowedHosts, allowedOrigins, remoteOrigin, csrf, convex, countySales}) {
  response.setHeader("Cache-Control", "no-store");
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
  response.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'`);
  if (!allowedHosts.has(request.headers.host)) return response.writeHead(403).end("Invalid review host");
  const url = new URL(request.url, "http://" + host);
  try {
    if (request.method === "GET" && url.pathname === "/county-sales") {
      const zip = url.searchParams.get("zip") || "";
      const kind = url.searchParams.get("kind");
      const json = (status, value) => response.writeHead(status, {"Content-Type":"application/json"}).end(JSON.stringify(value));
      if (!/^[0-9]{5}$/.test(zip) || !["land", "improved"].includes(kind)) {
        return json(400, {error:"Choose a five-digit ZIP and building value filter."});
      }
      try {
        const rows = await countySales();
        const results = rows.filter((row) => row.zip === zip && row.land === (kind === "land"))
          .sort((a, b) => b.sold.localeCompare(a.sold)).slice(0, 20);
        return json(200, results);
      } catch {
        return json(503, {error:"The county sales index is unavailable."});
      }
    }
    if (request.method === "GET" && url.pathname === "/parcel") {
      const pin = url.searchParams.get("pin") || "";
      const json = (status, value) => response.writeHead(status, {"Content-Type":"application/json"}).end(JSON.stringify(value));
      if (!/^[0-9]{6,20}$/.test(pin)) return json(400, {error:"Enter a numeric parcel ID."});
      const endpoint = new URL("https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query");
      endpoint.search = new URLSearchParams({
        f:"json", where:"parno = '" + pin + "' OR altparno = '" + pin + "'",
        outFields:"parno,siteadd,scity,cntyname,gisacres,parval,saledate",
        returnGeometry:"false", resultRecordCount:"8",
      });
      try {
        const upstream = await fetch(endpoint, {signal:AbortSignal.timeout(10000)});
        const result = await upstream.json();
        if (!upstream.ok || !Array.isArray(result.features)) throw new Error("Invalid response");
        return json(200, result.features.map((feature) => feature.attributes));
      } catch {
        return json(502, {error:"NC OneMap is unavailable. Try again later."});
      }
    }
    if (request.method === "GET" && url.pathname === "/deals.csv") {
      const ids = (url.searchParams.get("ids") || "").split(",").filter(Boolean);
      if (ids.length > 100 || ids.some((id) => !/^[a-z0-9]{20,64}$/.test(id))) {
        return response.writeHead(400).end("Invalid deal selection");
      }
      const deals = ids.length ? await convex("staging:listReviewDeals", {}) : [];
      const byId = new Map(deals.map((deal) => [deal.id, deal]));
      const rows = [...new Set(ids)].map((id) => byId.get(id)).filter(Boolean);
      const quote = (value) => {
        const text = String(value ?? "");
        const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
        return '"' + safe.replaceAll('"', '""') + '"';
      };
      const csv = [["Property", "Property type", "Asking price", "ARV", "Repair estimate", "Score", "Approval"],
        ...rows.map((deal) => [deal.address, deal.propertyType, deal.askingPrice, deal.arv, deal.repairEstimate, deal.score,
          deal.active ? "approved" : "staged"])]
        .map((row) => row.map(quote).join(",")).join("\r\n");
      response.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="wholestack-deals.csv"',
      });
      return response.end(csv);
    }
    if (request.method === "GET" && url.pathname === "/") {
      const deals = await convex("staging:listReviewDeals", {});
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end(page(deals, url.searchParams.has("approved") ? "Deal approved." : url.searchParams.has("staged") ? "Deal saved to the queue." : "", nonce, csrf, ...await Promise.all([
        convex("leadDiscovery:catawba", {}).catch(() => null),
        convex("leadDiscovery:gaston", {}).catch(() => null),
      ])));
    }
    if (request.method === "POST" && ["/approve", "/intake"].includes(url.pathname)) {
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
      if (url.pathname === "/intake") {
        const field = (name) => (form.get(name) || "").trim();
        const street = field("street");
        const city = field("city");
        const state = field("state").toUpperCase();
        const zip = field("zip");
        const kind = field("kind");
        const ask = Number(field("ask"));
        const arv = Number(field("arv"));
        const repair = Number(field("repair"));
        if (!street || street.length > 200 || !city || city.length > 80 ||
            !/^[A-Z]{2}$/.test(state) || !/^[0-9]{5}$/.test(zip) ||
            !["SFR", "Duplex", "Multi", "Land"].includes(kind) || !field("repair") ||
            ![ask, arv, repair].every(Number.isFinite) || ask <= 0 || arv <= ask || repair < 0) {
          return response.writeHead(400, {"Content-Type":"text/plain; charset=utf-8"})
            .end("Check the address and dollar amounts. Estimated resale value must exceed asking price.");
        }
        const normalized = street.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
        if (!normalized) return response.writeHead(400).end("Invalid street address");
        await convex("staging:createDeal", {
          property_address: street + ", " + city + ", " + state + " " + zip,
          address_normalized: normalized, city, state, zip, property_type: kind,
          beds: 0, baths: 0, sqft: 0, asking_price: ask, arv, repair_estimate: repair,
          repair_scope: "Unspecified", margin: (1 - (ask + repair) / arv) * 100,
          deal_score: 0, best_strategy: "Unspecified", comp_confidence: "Unverified",
          source_type: "dashboard-manual", photos: [],
        });
        return response.writeHead(303, {Location:"/?staged=1"}).end();
      }
      const dealId = form.get("dealId");
      if (!dealId || !/^[a-z0-9]{20,64}$/.test(dealId)) return response.writeHead(400).end("Invalid deal ID");
      await convex("staging:approveDeal", { dealId });
      return response.writeHead(303, { Location: "/?approved=1" }).end();
    }
    response.writeHead(404).end();
  } catch {
    response.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }).end("Convex could not complete the request. Return to Staged Deals and retry.");
  }
}
