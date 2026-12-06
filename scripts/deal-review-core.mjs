export async function requestConvex(name, args, serviceUrl, token) {
    const routes = {"staging:listReviewDeals":"/dashboard/list", "staging:approveDeal":"/dashboard/approve",
      "staging:createDeal":"/dashboard/intake", "leadDiscovery:catawba":"/dashboard/discovered-leads", "leadDiscovery:gaston":"/dashboard/discovered-leads/gaston"};
    if (!serviceUrl || !token || !routes[name]) throw new Error("Hosted review service is not configured");
    const endpoint = new URL(routes[name], serviceUrl);
    if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".convex.site")) {
      throw new Error("Invalid Convex review service URL");
    }
    const response = await fetch(endpoint, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(15000),
      headers: {"Authorization":"Bearer " + token, "Content-Type":"application/json"},
      body: JSON.stringify(args),
    });
    // Fail on redirects without forwarding the review token to another URL.
    if (!response.ok) throw new Error("Convex review request failed");
    return (await response.json()).data;
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const escape = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

const offerFields = [
  ["resaleLow", "Low resale estimate"],
  ["resaleHigh", "High resale estimate"],
  ["costs", "Total repairs, closing, and holding costs"],
  ["profit", "Buyer’s target profit"],
  ["fee", "Target assignment fee"],
];

function reviewOffer(form, roster) {
  const amounts = offerFields.map(([key]) => {
    const value = form.get(key);
    return value?.trim() ? Number(value) : NaN;
  });
  const [resaleLow, resaleHigh, costs, profit, fee] = amounts;
  const askInput = form.get("sellerAsk")?.trim();
  const sellerAsk = askInput ? Number(askInput) : null;
  const market = form.get("market");
  const kind = form.get("kind");
  if (amounts.some(value => !Number.isFinite(value) || value < 0 || value > 100_000_000) ||
      resaleLow <= 0 || resaleHigh < resaleLow ||
      (sellerAsk !== null && (!Number.isFinite(sellerAsk) || sellerAsk <= 0 || sellerAsk > 100_000_000)) ||
      !/^[0-9]{5}$/.test(market ?? "") || !["SFR", "Duplex", "Multi", "Land"].includes(kind)) {
    return null;
  }
  const buyerCeiling = resaleLow - costs - profit;
  const maxOffer = resaleHigh - costs - profit - fee;
  const offer = maxOffer > 0 ? {
    low: Math.max(0, Math.floor(buyerCeiling - fee)),
    high: Math.floor(maxOffer),
    targetFee: fee,
  } : null;
  const buyerPrice = offer && offer.low > 0 ? offer.low + fee : null;
  const matches = buyerPrice !== null && Array.isArray(roster) ? roster.filter(buyer =>
    buyer?.cashVerified === true && buyer.contactAllowed === true &&
    typeof buyer.name === "string" && buyer.name.trim() &&
    Array.isArray(buyer.zips) && buyer.zips.includes(market) &&
    Array.isArray(buyer.propertyTypes) && buyer.propertyTypes.includes(kind) &&
    Number.isFinite(buyer.maxPrice) && buyer.maxPrice >= buyerPrice &&
    (buyer.minPrice === undefined || (Number.isFinite(buyer.minPrice) && buyer.minPrice <= buyerPrice))
  ).slice(0, 10).map(buyer => buyer.name.trim().slice(0, 120)) : [];
  const assignmentAtAsk = sellerAsk === null ? null : {
    low: Math.max(0, Math.floor(buyerCeiling - sellerAsk)),
    high: Math.max(0, Math.floor(resaleHigh - costs - profit - sellerAsk)),
    targetFitsLow: sellerAsk + fee <= buyerCeiling,
    targetFitsHigh: sellerAsk + fee <= resaleHigh - costs - profit,
  };
  return {offer, assignmentAtAsk, buyerPrice, matches: [...new Set(matches)], rosterAvailable: Array.isArray(roster)};
}

// Manually reviewed Canopy MLS sales published by Redfin, keyed to the county parcel.
const reviewedGastonSales = new Map([["196765", {
  subject: "Single-family · 2 beds · 1 bath · 846 sq ft",
  subjectSource: "https://www.redfin.com/NC/Gastonia/96-Park-Dr-28054/home/41031771",
  sales: [
  {
    "address": "1727 Spencer Mountain Rd",
    "date": "2026-11-18",
    "price": 110000,
    "sqft": 975,
    "rooms": "2 beds · 1.5 baths",
    "condition": "Renovation needed per listing",
    "source": "https://www.redfin.com/NC/Gastonia/1727-Spencer-Mountain-Rd-28054/home/41056401",
    "scenario": false
  },
  {
    "address": "1323 Second St",
    "date": "2026-11-13",
    "price": 132500,
    "sqft": 710,
    "rooms": "2 beds · 1 bath",
    "condition": "Move-in ready per listing",
    "source": "https://www.redfin.com/NC/Gastonia/1323-Second-St-28054/home/41032659",
    "scenario": true
  },
  {
    "address": "2827 E Long Ave",
    "date": "2026-10-22",
    "price": 195000,
    "sqft": 780,
    "rooms": "2 beds · 1 bath",
    "condition": "Renovated with a detached finished-use space per listing",
    "source": "https://www.redfin.com/NC/Gastonia/2827-E-Long-Ave-28054/home/41032488",
    "scenario": false
  },
  {
    "address": "2606 E Spencer Ave",
    "date": "2026-06-11",
    "price": 125500,
    "sqft": 665,
    "rooms": "2 beds · 1 bath",
    "condition": "Partial updates and unfinished kitchen per listing",
    "source": "https://www.redfin.com/NC/Gastonia/2606-E-Spencer-Ave-28054/home/41031252",
    "scenario": true
  }
],
}]]);

function reviewedSalesPanel(county, parcel, now = Date.now()) {
  const research = county === "Gaston" ? reviewedGastonSales.get(String(parcel).trim()) : null;
  if (!research) return "";
  const cutoff = new Date(now - 365 * 86400000).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  const current = research.sales.filter(sale => sale.date >= cutoff && sale.date <= today);
  const benchmarks = current.filter(sale => sale.scenario).map(sale => sale.price);
  const priceInputs = benchmarks.length >= 2 ? {low:Math.min(...benchmarks), high:Math.max(...benchmarks)} : null;
  return `<section class="reviewed-sales" aria-label="Reviewed nearby sales">
    <h3>Reviewed nearby sales</h3>
    <p><a href="${escape(research.subjectSource)}">Subject property record</a> · ${escape(research.subject)}</p>
    ${current.length ? `<ul>${current.map(sale => `<li>
      <a href="${escape(sale.source)}">${escape(sale.address)}</a> <strong>${currency.format(sale.price)}</strong>
      <span>${escape(sale.date)} · ${escape(sale.rooms)} · ${sale.sqft.toLocaleString("en-US")} sq ft</span>
      <span>${escape(sale.condition)}${sale.scenario ? " · Scenario reference" : ""}</span>
    </li>`).join("")}</ul>` : "<p>Reviewed sales are older than 12 months.</p>"}
    ${priceInputs ? `<p>Scenario references: <strong>${currency.format(priceInputs.low)}–${currency.format(priceInputs.high)}</strong>. This is the observed price span for the two marked sales. Confirm the subject’s condition before using any resale assumption.</p>
    <button type="button" class="use-reviewed-sales" data-low="${priceInputs.low}" data-high="${priceInputs.high}" disabled>Use prices for a scenario</button>
    <p class="reviewed-sales-status" role="status"></p>` : ""}
    <small>Sources: Canopy MLS via Redfin. Sales reviewed individually.</small>
  </section>`;
}

/** @type {[string, string, [("house" | "land"), string, string, string][]][]} */
const nationalBuyerMarkets = [
  ["AL","Alabama",[["house","https://newdayproperties.com/faqs/","New Day Properties","Alabama as-is homes"],["land","https://harrislandwork.com/","Harris Family Landwork","Alabama land. Reviews access, size and terrain."]]],
  ["AK","Alaska",[["house","https://alaska.as-ishomebuyer.com/we-buy-houses/","As-Is Home Buyer Alaska","Alaska as-is home inquiries"],["land","https://libertypropertysolutions.org/states/alaska","Liberty Property Solutions","Alaska parcel submissions"]]],
  ["AZ","Arizona",[["house","https://planetazholdings.com/","Planet AZ Holdings","Phoenix metro, including Scottsdale. Cash or terms."],["land","https://www.first48offers.com/land/arizona/how-we-buy-land/","First 48 Offers","Arizona land"]]],
  ["AR","Arkansas",[["house","https://mantlepropertybuyers.com/contact/","Mantle Property Buyers","Central Arkansas"],["land","https://skyriverproperties.com/sell-land/arkansas/","Sky River Properties","Arkansas land"]]],
  ["CA","California",[["house","https://www.californiacashbuyer.com/contact-us/","California Cash Buyer","California cash-offer inquiries"],["land","https://www.landbuyers.com/states/sell-land-in-california","Land Buyers","California land"]]],
  ["CO","Colorado",[["house","https://hbrcolorado.com/index.html","HBR Colorado","Colorado Springs and nearby markets"],["land","https://colandbuyers.com/","Colorado Land Buyers","Rural vacant land"]]],
  ["CT","Connecticut",[["house","https://www.connecticutwebuyhouses.com/tell-us-about-your-property/","Connecticut We Buy Houses","As-is Connecticut houses"],["land","https://wallstreetgroupllc.com/sell-your-land-connecticut/","Wall Street Group","Connecticut land"]]],
  ["DE","Delaware",[["house","https://www.delawarecashhousebuyers.com/contact-us/","Delaware Cash House Buyers","Buys houses to renovate and resell"],["land","https://wallstreetgroupllc.com/sell-your-land-delaware/","Wall Street Group","Delaware land"]]],
  ["FL","Florida",[["house","https://danbuysfloridahomes.com/","Dan Buys Florida Homes","Advertises as-is houses across all 67 counties. May buy or assign."],["land","https://www.fllandassets.com/situations/vacant-abandoned","Florida Land Assets","Vacant or abandoned Florida land"]]],
  ["GA","Georgia",[["house","https://jeffbuysrei.com/","Jeff Buys REI","Invites wholesale submissions across 22 Georgia counties. Advertises up to $1M ARV."],["land","https://rayvonrealestate.com/","Rayvon Real Estate","Georgia land"]]],
  ["HI","Hawaii",[["house","https://www.hawaiicommunitydevelopmentinvestments.com/","Hawaii Community Development & Investment Group","As-is Hawaii houses"],["land","https://www.webuylandhawaii.com/contact-us/","We Buy Land Hawaii","Vacant land. Confirm island and access requirements."]]],
  ["ID","Idaho",[["house","https://pivot21.com/","Pivot 21","Idaho Falls, Pocatello, Blackfoot, Rexburg and Shelley"],["land","https://wallstreetgroupllc.com/sell-your-land-idaho/","Wall Street Group","Idaho land"]]],
  ["IL","Illinois",[["house","https://www.webuyilhousesforcash.com/contact-us/","We Buy IL Houses For Cash","Illinois house inquiries"],["land","https://evolvinghomesolutions.com/land/","Evolving Home Solutions","Vacant lots and land across Illinois"]]],
  ["IN","Indiana",[["house","https://www.davebuyshousesindiana.com/contact","Dave Buys Houses","Direct principal purchase advertised"],["land","https://indianalandcompany.com/buy-land","Indiana Land Company","Land and farms in Indiana and Kentucky"]]],
  ["IA","Iowa",[["house","https://parkstreetbuyers.com/contact-us-1","Park Street Buyers","Des Moines metro and other Iowa markets. Uses ownership or affiliate groups."],["land","https://blueoxlandco.com/sell-land-in-iowa","Blue Ox Land Co.","Iowa land"]]],
  ["KS","Kansas",[["house","https://directhomeofferskc.com/","Direct Home Offers KC","Kansas City market"],["land","https://wallstreetgroupllc.com/sell-your-land-kansas/","Wall Street Group","Kansas land"]]],
  ["KY","Kentucky",[["house","https://www.cashhomebuyersky.com/contact/","Cash Home Buyers KY","Kentucky cash-offer inquiries"],["land","https://dgschell.com/sell-your-land/","DG Schell Land Company","Kentucky land inquiries"]]],
  ["LA","Louisiana",[["house","https://www.biggerequity.com/louisiana/","BiggerEquity","Claims as-is house coverage in every parish"],["land","https://www.elelsiland.com/","El El Si","North Louisiana land"]]],
  ["ME","Maine",[["house","https://www.selltowaypointproperties.com/get-a-cash-offer-today/","Waypoint Properties","As-is Maine houses"],["land","https://wallstreetgroupllc.com/sell-your-land-maine/","Wall Street Group","Maine land"]]],
  ["MD","Maryland",[["house","https://mdcashhomebuyers.com/contact-us/","MD Cash Home Buyers","Maryland cash-offer inquiries"],["land","https://sellmarylandland.com/contact/","Sell Maryland Land","Maryland land inquiries"]]],
  ["MA","Massachusetts",[["house","https://valentgas.com/about/","Valentgas Properties","Plymouth area"],["land","https://hermodhomes.com/sell-land-massachusetts","Hermod Homes","Massachusetts land"]]],
  ["MI","Michigan",[["house","https://cash4asis.com/","Cash4AsIs","Downriver communities and Monroe County"],["land","https://www.selllandcash.com/sell-land-michigan/","Sell Land Cash","Rural acreage, lots and agricultural land"]]],
  ["MN","Minnesota",[["house","https://cashhomesminnesota.com/contact-us","We Buy MN Houses","Minnesota house inquiries"],["land","https://blueoxlandco.com/text-us","Blue Ox Land Co.","Vacant, rural and inherited land. Minnesota-based."]]],
  ["MS","Mississippi",[["house","https://biernatinvestments.com/","Biernat Investments","Mississippi house inquiries"],["land","https://timberacquisitions.com/we-pay-cash-for-land-mississippi","Timber Acquisitions","Timber and acreage. Confirm tract minimum."]]],
  ["MO","Missouri",[["house","https://www.selltousahome.com/about/st-louis-mo","USA Home Buyers","St. Louis City inquiries"],["land","https://skyriverproperties.com/sell-land/missouri/","Sky River Properties","Missouri land"]]],
  ["MT","Montana",[["house","https://www.ibuymt.com/","Snowshoe Peak Investments","Montana cash-offer inquiries"],["land","https://landquestpro.com/","LandQuest Pro","Montana land. Bozeman-based."]]],
  ["NE","Nebraska",[["house","https://gridnebraska.com/contact-us/","GRID Nebraska","Lincoln-area house inquiries"],["land","https://wallstreetgroupllc.com/sell-your-land-nebraska/","Wall Street Group","Nebraska land"]]],
  ["NV","Nevada",[["house","https://www.plotpropertygroup.com/about/","Plot Property Group","Nevada house inquiries through Plot Property Group"],["land","https://wallstreetgroupllc.com/sell-your-land-nevada/","Wall Street Group","Nevada land"]]],
  ["NH","New Hampshire",[["house","https://www.nekpropertypurchase.com/contact/","NEK Property Purchase","Regional provider. Confirm the New Hampshire town."],["land","https://wallstreetgroupllc.com/sell-your-land-new-hampshire/","Wall Street Group","New Hampshire land"]]],
  ["NJ","New Jersey",[["house","https://heliosbuysnj.com/contact-us/","Helios Buys NJ","New Jersey house inquiries"],["land","https://libertypropertysolutions.org/states/new-jersey","Liberty Property Solutions","New Jersey parcels"]]],
  ["NM","New Mexico",[["house","https://cashforhomesabq.com/","Cash for Homes ABQ","Albuquerque area"],["land","https://nmlot.com/sell","NMLOT","New Mexico parcel submissions"]]],
  ["NY","New York",[["house","https://cashouseny.com/","Cashouse NY","New York house inquiries"],["land","https://www.cheapusland.com/sell-your-land/","CheapUSLand.com","Raw land in New York"]]],
  ["NC","North Carolina",[["house","https://monthavencapital.com/service-areas/","Monthaven Home Buyers","Gaston, Cleveland, Lincoln and Catawba. Explicitly lists Ranlo and ZIP 28054."],["land","https://buy-sell.land/counties/catawba","Buy Sell Land NC","Catawba vacant lots, rural acreage and infill parcels"]]],
  ["ND","North Dakota",[["house","https://www.solutioninvestmentsllc.com/how-we-buy-houses/","Solution Investments","Fargo–Moorhead market"],["land","https://www.landbuyers.com/states/sell-land-in-north-dakota","Land Buyers","Advertises vacant land in all 53 counties"]]],
  ["OH","Ohio",[["house","https://ohinvestorgroup.com/","OH Investor Group","Cleveland-area inquiries"],["land","https://sellohioland.net/contact/","Sell Ohio Land","Ohio land inquiries"]]],
  ["OK","Oklahoma",[["house","https://www.oklahomacashhomebuyer.com/our-company/","Oklahoma Cash Home Buyer","Tulsa and Oklahoma City are listed"],["land","https://skyriverproperties.com/sell-land/oklahoma/","Sky River Properties","Oklahoma land"]]],
  ["OR","Oregon",[["house","https://www.ochbuyers.com/contact-us/","Oregon Cash Home Buyers","Oregon house inquiries"],["land","https://kltxchange.com/","Klamath Land and Timber Exchange","Oregon vacant land. Confirm tract type and region."]]],
  ["PA","Pennsylvania",[["house","https://www.webuyhousesinpennsylvania.com/contact-us/","We Buy Houses In Pennsylvania","Pennsylvania cash-offer inquiries"],["land","https://wallstreetgroupllc.com/sell-your-land-pennsylvania/","Wall Street Group","Pennsylvania land"]]],
  ["RI","Rhode Island",[["house","https://anchorhomebuyersri.com/contact-us/","Anchor Home Buyers","Rhode Island cash-offer inquiries"],["land","https://wallstreetgroupllc.com/sell-your-land-rhode-island/","Wall Street Group","Rhode Island land"]]],
  ["SC","South Carolina",[["house","https://asquaredinvest.com/about-us/","A² Investments","South Carolina homebuyer prospect. Check permitted deal structure first."],["land","https://www.jellcapital.com/south-carolina","JELL Capital Investments","South Carolina land"]]],
  ["SD","South Dakota",[["house","https://www.selltofirstlight.com/contact-us/","First Light Properties","Rapid City area"],["land","https://wallstreetgroupllc.com/sell-your-land-south-dakota/","Wall Street Group","South Dakota land"]]],
  ["TN","Tennessee",[["house","https://www.realestatesolutionstn.com/contact-us/","Real Estate Solutions of Tennessee","Maryville area"],["land","https://www.jellcapital.com/tennessee","JELL Capital Investments","Tennessee land"]]],
  ["TX","Texas",[["house","https://www.usaequityinvestors.com/sell-my-house-fast-texas/","USA Equity Investors","Texas cash-offer inquiries"],["land","https://shebuysland.com/","She Buys Land","Texas land. Also advertises Carolina coverage."]]],
  ["UT","Utah",[["house","https://newleafbuyshomes.com/","New Leaf Home Buyers","Utah homebuyer prospect. Confirm target ZIP."],["land","https://sellutahland.net/contact/","Sell Utah Land","Vacant, rural and inherited lots in all 29 counties advertised"]]],
  ["VT","Vermont",[["house","https://starthingvalley.com/sell/vermont","Star Thing Valley","As-is Vermont houses and land"],["land","https://vermontlandoffers.com/contact","Vermont Land Offers","Vermont land inquiries"]]],
  ["VA","Virginia",[["house","https://www.sellyourvirginiahousenow.com/contact-us/","Home Investors of America","Virginia cash-offer inquiries"],["land","https://www.madibuilt.com/land-acquisition","MadiBuilt","Builder land acquisitions around Fredericksburg"]]],
  ["WA","Washington",[["house","https://www.washingtonhomesolutions.com/cash-home-buyers","Washington Home Solutions","Direct as-is offers advertised"],["land","https://webuywashingtonland.net/contact/","We Buy Washington Land","Washington land inquiries"]]],
  ["WV","West Virginia",[["house","https://onwardventuresre.com/get-a-cash-offer-today/","Onward Ventures RE","West Virginia, Ohio and Pennsylvania house inquiries"],["land","https://ohiovalleylandpartners.com/sell-land/west-virginia","Ohio Valley Land Partners","West Virginia vacant land"]]],
  ["WI","Wisconsin",[["house","https://www.cashhousebuyerwi.com/contact-us/","Cash House Buyer WI","Wisconsin house inquiries"],["land","https://libertypropertysolutions.org/states/wisconsin","Liberty Property Solutions","Wisconsin parcels"]]],
  ["WY","Wyoming",[["house","https://wyohouses.com/about-us/","Wyohouses","Wyoming house inquiries"],["land","https://www.landboss.net/sell-land-for-cash/wyoming","Land Boss","Vacant Wyoming land"]]],
];

function nationalBuyerDirectory(nonce) {
  const stateOptions = nationalBuyerMarkets.map(([code, state]) =>
    `<option value="${code}">${escape(state)}</option>`).join("");
  const marketGroups = nationalBuyerMarkets.map(([code, state, entries]) =>
    `<section data-buyer-market="${code}" hidden>
      <h4>${escape(state)}</h4>
      <ul class="buyer-directory">${entries.map(([property, url, name, note]) =>
        `<li data-buyer-property="${property}"><a href="${escape(url)}">${escape(name)}</a>
          <span>${property === "house" ? "House" : "Land"} prospect</span><p>${escape(note)}</p></li>`).join("")}</ul>
    </section>`).join("");
  return `<section class="draft" aria-labelledby="national-buyers-title">
    <h3 id="national-buyers-title">U.S. buyer directory</h3>
    <p>Browse 100 house and land prospect entries across all 50 states. Confirm their current buy box, funding, and whether they accept deals from wholesalers before relying on a prospect.</p>
    <div class="deal-filters">
      <label>State <select id="buyer-market" aria-controls="national-buyer-results"><option value="">Choose a state</option>${stateOptions}</select></label>
      <label>Buyer property type <select id="buyer-property" aria-controls="national-buyer-results"><option value="">House and land</option><option value="house">House</option><option value="land">Land</option></select></label>
    </div>
    <p id="national-buyer-status" role="status">Choose a state to see buyer prospects.</p>
    <div id="national-buyer-results">${marketGroups}</div>
    <details>
      <summary>Published buy boxes and wholesaler intake</summary>
      <p>Use these public criteria to guide your search. Confirm the latest limits and the buyer’s funding for a specific deal.</p>
      <ul class="buyer-directory">
        <li><a href="https://blueoxlandco.com/buy-box">Blue Ox Land Co.</a><span>Rural land · all 50 states</span>
          <p>Vacant rural land from 1 acre, with a preference for 20+ acres and recorded access. Most active in MN, WI, IA, IN, NC, TN, GA, and SC. Gather the county, parcel ID, acreage, asking price, access, and seller situation. <a href="https://blueoxlandco.com/submit-a-deal">Submit a land lead</a>.</p></li>
        <li><a href="https://coventhomes.com/sell/wholesalers">Covent Homes</a><span>Detached houses · 10 states</span>
          <p>Markets include TX, GA, TN, FL, IN, MO, KS, NC, CA, and AL. Reviews early leads and deals under contract. Publishes assignment and double-close options. Submit the address and photos, then confirm the active ZIPs and price limits.</p></li>
        <li><a href="https://nilpatelrealestate.com/submit-a-deal/">Nil Patel Real Estate</a><span>Houses and infill land · Metro Atlanta</span>
          <p>Reviews distressed houses, townhomes, duplexes, small multifamily, and infill tear-down lots. Publishes assignment and double-close options. Send contract status, price, comparable sales, estimated repairs, and photos.</p></li>
        <li><a href="https://dallashomesforcash.com/wholesalers">Dallas Homes for Cash</a><span>Wholesaler partner · Dallas–Fort Worth</span>
          <p>Requires a signed purchase contract, inspection access, address, estimated resale value, repair estimate, photos, contract price, and proposed fee. Usually partners to find an end buyer. Direct purchases are occasional.</p></li>
      </ul>
    </details>
    <p><a href="https://www.usa.gov/real-estate-sales">Federal property and land listings</a> · You can also add a deal from any state to Draven Real Estate.</p>
  </section>
  <script nonce="${nonce}">
    (() => {
      const market = document.querySelector("#buyer-market");
      const property = document.querySelector("#buyer-property");
      const status = document.querySelector("#national-buyer-status");
      const groups = document.querySelectorAll("#national-buyer-results [data-buyer-market]");
      function filterBuyers() {
        let count = 0;
        for (const group of groups) {
          group.hidden = group.dataset.buyerMarket !== market.value;
          if (group.hidden) continue;
          for (const buyer of group.querySelectorAll("[data-buyer-property]")) {
            buyer.hidden = Boolean(property.value && buyer.dataset.buyerProperty !== property.value);
            if (!buyer.hidden) count++;
          }
        }
        status.textContent = market.value
          ? count + (count === 1 ? " prospect in " : " prospects in ") + market.selectedOptions[0].textContent + "."
          : "Choose a state to see buyer prospects.";
      }
      market.addEventListener("change", filterBuyers);
      property.addEventListener("change", filterBuyers);
      filterBuyers();
    })();
  </script>`;
}

const researchStatuses = {new: "Needs review", underwriting: "Underwriting", hold: "On hold", archived: "Archived"};
const researchMessages = {
  saved:"Research lead saved.", duplicate:"This property is already in the research inbox.",
  updated:"Research status updated.", stale:"The status has changed. Review the current status and try again.",
  invalid:"Check the address, state, ZIP, asking price and source URL.",
  unavailable:"Research storage is unavailable. Try again later.",
};

function researchInbox(rows, csrf, result, aiAvailable) {
  const message = Object.hasOwn(researchMessages, result) ? researchMessages[result] : "";
  const fields = rows === null ? `<p>Research storage is currently unavailable.</p>` : `
    <details><summary>Save a research lead</summary>
      <form class="draft deal-filters" action="/research/save" method="post">
        <input type="hidden" name="csrf" value="${csrf}">
        <label>Street address <input name="address" maxlength="200" required autocomplete="street-address"></label>
        <label>City <input name="city" maxlength="80" required autocomplete="address-level2"></label>
        <label>State <select name="state" required autocomplete="address-level1"><option value="">Choose a state</option>
          ${nationalBuyerMarkets.map(([code, state]) => `<option value="${code}">${escape(state)}</option>`).join("")}</select></label>
        <label>ZIP <input name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required autocomplete="postal-code"></label>
        <label>Property type <select name="kind" required><option value="">Choose type</option><option value="house">House</option><option value="land">Land</option><option value="other">Other</option></select></label>
        <label>Asking price, if known ($) <input name="ask" type="number" inputmode="decimal" min="0.01" max="100000000" step="0.01"></label>
        <label>Source link <input name="source" type="url" placeholder="https://" maxlength="800" required></label>
        <label>Research notes <textarea name="notes" rows="3" maxlength="500"></textarea></label>
        <button type="submit">Save research lead</button>
      </form>
    </details>
    ${rows.length ? `<ul class="buyer-directory">${rows.map(row => `<li>
      <a href="${escape(row.source_url)}" rel="noreferrer">${escape(row.address + ", " + row.city + ", " + row.state + " " + row.zip)}</a>
      <span>${escape(row.property_type)} · ${row.asking_price == null ? "Asking price unknown" : currency.format(row.asking_price) + " asking"}</span>
      ${row.notes ? `<p>${escape(row.notes)}</p>` : ""}
      ${aiAvailable ? `<form class="research-ai" action="/research/ai-screen" method="post">
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="id" value="${escape(row.id)}">
        <button type="submit" disabled>Run AI review</button>
        <p role="status" class="research-ai-result"></p>
      </form>` : ""}
      <form class="draft deal-filters" action="/research/status" method="post">
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="id" value="${escape(row.id)}">
        <input type="hidden" name="previous" value="${escape(row.status)}">
        <label>Status <select name="status">${Object.entries(researchStatuses).map(([key, label]) =>
          `<option value="${key}"${key === row.status ? " selected" : ""}>${label}</option>`).join("")}</select></label>
        <button type="submit">Update status</button>
      </form>
    </li>`).join("")}</ul>` : `<p>No saved research leads yet.</p>`}`;
  return `<section class="draft" id="research-inbox" aria-labelledby="research-inbox-title">
    <h2 id="research-inbox-title">Research inbox</h2>
    <p>Save a lead in any state before you have a resale estimate or repair budget.</p>
    <p>AI can flag what to verify. You approve deals and sign contracts.</p>
    ${message ? `<p role="status">${message}</p>` : ""}
    ${fields}
  </section>`;
}

function researchLead(form) {
  const field = name => (form.get(name) ?? "").trim();
  const address = field("address");
  const addressKey = address.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const city = field("city");
  const state = field("state").toUpperCase();
  const zip = field("zip");
  const kind = field("kind");
  const amount = field("ask");
  const ask = amount ? Number(amount) : null;
  const notes = field("notes");
  const origin = field("source");
  if (!addressKey || address.length > 200 || !city || city.length > 80 ||
      !nationalBuyerMarkets.some(([code]) => code === state) || !/^[0-9]{5}$/.test(zip) ||
      !["house", "land", "other"].includes(kind) || notes.length > 500 || !origin || origin.length > 800 ||
      (ask !== null && (!Number.isFinite(ask) || ask < 0.01 || ask > 100000000))) return null;
  let link;
  try { link = new URL(origin); } catch { return null; }
  if (link.protocol !== "https:" || link.username || link.password || link.href.length > 800) return null;
  return {address, addressKey, city, state, zip, kind, ask, source:link.href, notes};
}

function page(deals, message, nonce, csrf, catawba, gaston, researchRows, researchResult, aiAvailable) {
  const today = new Intl.DateTimeFormat("en-CA", {timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
  const countyInbox = (discovery, county, id, sourceUrl) => {
    const notices = (discovery?.records ?? []).filter(row => row.auctionDate >= today)
      .sort((a, b) => a.auctionDate.localeCompare(b.auctionDate));
    const leadRows = notices.map(row => `<li class="lead-card"><strong>${escape(row.address)}</strong><br>
      Auction ${escape(row.auctionDate)} · Starting bid ${escape(row.startingBid || "unpublished")} · Parcel ${escape(row.parcel)} · Case ${escape(row.caseNumber)}
      <details class="lead-packet" data-parcel="${escape(row.parcel)}" data-county="${county}"><summary>Review packet</summary>
        <p class="lead-parcel-status" role="status"></p>
        <div class="lead-parcel-imagery"></div>
        ${reviewedSalesPanel(county, row.parcel)}
        <p class="tool-note">Confirm the parcel, resale comps, acquisition costs, and auction terms. The published bid is the county’s opening figure.</p>
        <label>Buyer interest draft<textarea rows="4">Hi [First name], I’m researching a public auction notice for ${escape(row.address)} (county parcel ${escape(row.parcel)}). Is this area in your current buy box? I can share the county notice if you’d like to review it.</textarea></label>
        <form class="lead-offer" method="post" action="/lead-review/offer">
          <input type="hidden" name="csrf" value="${csrf}">
          <label>Confirmed property ZIP <input name="market" required pattern="[0-9]{5}" inputmode="numeric" value="${escape(row.address.match(/(?:^|[^0-9])([0-9]{5})(?:-[0-9]{4})?$/)?.[1] ?? "")}"></label>
          <label>Confirmed property type <select name="kind" required><option value="">Select type</option><option>SFR</option><option>Duplex</option><option>Multi</option><option>Land</option></select></label>
          ${offerFields.map(([key, label]) => `<label>${label} ($)<input name="${key}" type="number" inputmode="decimal" min="0" max="100000000" step="0.01"${key === "fee" ? ' value="10000"' : ""} required></label>`).join("")}
          <label>Seller asking price, if known ($)<input name="sellerAsk" type="number" inputmode="decimal" min="0.01" max="100000000" step="0.01"></label>
          <button type="submit" disabled>Calculate and check buyers</button>
          <p role="status" class="lead-offer-result"></p>
        </form>
      </details></li>`).join("");
    const staleDiscovery = discovery && Date.now() - discovery.checkedAt > 30 * 60 * 60 * 1000;
    const leadStatus = discovery
      ? "Last checked " + new Date(discovery.checkedAt).toLocaleString("en-US", {timeZone:"America/New_York", timeZoneName:"short"})
      : "The last successful source check is unavailable.";
    return `<details id="${id}" class="county-inbox" open><summary>Needs Review · ${county} tax foreclosure notices (${notices.length})</summary>
    <p role="status">${escape(leadStatus)}${staleDiscovery ? " · The daily check is overdue." : ""}</p>
    <p>Review the county notice and parcel before pursuing a property. Starting bids are auction figures.</p>
    <p><a href="${sourceUrl}">County source</a></p>
    ${leadRows ? `<ul class="lead-cards">${leadRows}</ul>` : discovery ? "<p>No upcoming notices in the last successful check.</p>" : ""}
  </details>`;
  };
  const catawbaInbox = countyInbox(catawba, "Catawba", "lead-inbox", "https://www.catawbacountync.gov/county-services/tax/online-search/search-foreclosure-sales/");
  const gastonInbox = countyInbox(gaston, "Gaston", "gaston-inbox", "https://www.gastongov.com/669/Tax-Foreclosure-Sales");
  const automationStatus = (discovery) => {
    if (!Number.isFinite(discovery?.checkedAt) || !Array.isArray(discovery.records)) {
      return "Last successful check unavailable";
    }
    const checkedAt = new Date(discovery.checkedAt);
    const notices = discovery.records.filter(row => row.auctionDate >= today).length;
    const overdue = Date.now() - discovery.checkedAt > 30 * 60 * 60 * 1000;
    const easternTime = checkedAt.toLocaleString("en-US", {timeZone:"America/New_York", timeZoneName:"short"});
    return notices + (notices === 1 ? " upcoming notice · " : " upcoming notices · ") + easternTime +
      (overdue ? " · Daily check overdue" : "");
  };

  const rows = deals.map((deal) => `<tr data-property-type="${escape(deal.propertyType ?? "")}" data-deal-id="${escape(deal.id)}" data-approval="${deal.active ? "approved" : "staged"}" data-score="${escape(deal.score ?? "")}" data-asking="${escape(deal.askingPrice)}">
    <th scope="row">${escape(deal.address)}<br><small>${escape(deal.propertyType ?? "")}</small><br><button type="button" class="screen-deal" data-price="${escape(deal.askingPrice)}" data-arv="${escape(deal.arv)}" data-repairs="${escape(deal.repairEstimate ?? "")}" aria-label="Screen ${escape(deal.address)}" disabled>Screen deal</button></th><td data-label="Asking price">${currency.format(deal.askingPrice)}</td>
    <td data-label="ARV">${currency.format(deal.arv)}</td><td data-label="Score">${escape(deal.score ?? "Unscored")}</td>
    <td data-label="Approval">${deal.active ? "Approved" : `<form method="post" action="/approve">
      <input type="hidden" name="csrf" value="${csrf}">
      <button name="dealId" value="${escape(deal.id)}" aria-label="Approve ${escape(deal.address)}">Approve</button>
    </form>`}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Draven Real Estate</title>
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

    :root{color-scheme:light;--ink:#211d33;--muted:#625c73;--line:#e4dff0;--purple:#51338d;--surface:#fff}
    *{box-sizing:border-box}
    body{background:#f6f4fa;color:var(--ink);line-height:1.5}
    main{max-width:70rem;padding:clamp(1rem,4vw,2.75rem)}
    main>header{padding:clamp(1.15rem,4vw,2.3rem);background:linear-gradient(118deg,#23163e,#432b73 76%,#553b82);color:#fff;border-radius:1rem}
    .research-ai{margin:.85rem 0 .5rem}.research-ai-result{white-space:pre-wrap;overflow-wrap:anywhere}
    .workspace-actions{display:flex;flex-wrap:wrap;gap:.65rem;margin-top:1.1rem}
    .workspace-actions a{display:inline-flex;align-items:center;min-height:44px;padding:.55rem .95rem;border-radius:.55rem;background:#f7f2ff;color:#35245e;font-weight:700;text-decoration:none}
    .workspace-actions a:last-child{background:transparent;border:1px solid #bbabd9;color:white}
    main>header strong{font-size:.85rem;color:#ddd0fa}h1{line-height:1.12;margin:.25rem 0 0}
    h2{font-size:1.2rem;line-height:1.25;margin:1.6rem 0 .65rem}
    .dashboard-nav{display:flex;flex-wrap:wrap;gap:.45rem;margin:.85rem 0 1rem}
    .automation-sources{display:grid;gap:.65rem;margin:.75rem 0}
    .automation-sources div{background:#f5f1fb;border-radius:.5rem;padding:.7rem .8rem}
    .automation-sources dt{font-weight:700}.automation-sources dd{margin:.2rem 0 0}
    .dashboard-nav a{display:inline-flex;align-items:center;min-height:44px;padding:.25rem .75rem;border-radius:.55rem;color:var(--purple);background:#eee8f8;font-weight:650;text-decoration:none}
    main>details{background:var(--surface);border:1px solid var(--line);border-radius:.85rem;margin:.55rem 0;padding:0 1rem;overflow-wrap:anywhere}
    main>details>summary{display:flex;align-items:center;justify-content:space-between;gap:.75rem;cursor:pointer;list-style:none;min-height:3.1rem;padding:.65rem 0;font-weight:700}
    main>details>summary::-webkit-details-marker{display:none}
    main>details>summary::after{content:'+';display:grid;place-items:center;flex:0 0 1.75rem;height:1.75rem;border-radius:50%;background:#f1eafa;color:var(--purple);font-size:1.25rem;line-height:1}
    main>details[open]>summary::after{content:'−'}
    main>details[open]{padding-bottom:.8rem}main>details>p{margin:.55rem 0;color:var(--muted)}
    .county-inbox{border-color:#d4c3ed;background:#fcf9ff}.county-inbox>summary{color:#3e246e}
    .tool-note{margin:.35rem 0;color:var(--muted);font-size:.9rem}
    .deal-filters,#comp-search,#parcel-form{display:grid;gap:.75rem;align-items:end}
    .deal-filters{grid-template-columns:repeat(2,minmax(0,1fr));margin:.65rem 0 1rem}
    .deal-filters label,#comp-search label,#parcel-form label{display:grid;gap:.25rem;min-width:0;font-size:.875rem;font-weight:650}
    .deal-filters label:first-child{grid-column:1/-1}
    input:not([type=checkbox]):not([type=hidden]),select,textarea{max-width:100%;min-width:0;border:1px solid #cdc5df;background:#fff;color:var(--ink);border-radius:.5rem;font:inherit;font-size:1rem;padding:.55rem .65rem}
    .deal-filters input,.deal-filters select,#comp-search input,#comp-search select,#parcel-form input{width:100%;min-height:44px}
    button{min-height:44px;font-weight:650}button:disabled{opacity:.65;cursor:default}
    .deal-filter-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.5rem;grid-column:1/-1}
    .deal-filter-footer p{margin:0;color:var(--muted);font-size:.9rem}
    #export-deals{background:#f1eafa;color:var(--purple);font-size:.875rem}
    #comp-search,#parcel-form{border:0;padding:0;margin:.4rem 0;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto}
    #parcel-form{grid-template-columns:minmax(0,1fr) auto}
    #comp-search>p,#comp-search-list,#parcel-form>p,#parcel-form>small{grid-column:1/-1;margin:0}
    #comp-search-result:empty,#comp-search-list:empty,#parcel-result:empty{display:none}
    #comp-search-result{font-weight:700}#comp-search-list{padding:0;list-style:none;display:grid;gap:.45rem}
    #comp-search-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.15rem .55rem;padding:.7rem .75rem;border:1px solid var(--line);border-radius:.55rem;background:#faf8fd}
    .sale-address{overflow-wrap:anywhere}.sale-price{font-weight:700;white-space:nowrap}.sale-meta{grid-column:1/-1;font-size:.875rem;color:var(--muted)}
    .table th,.table td{vertical-align:middle}.screen-deal{margin-top:.4rem}
    @media(max-width:600px){
      main>header{padding:1rem 1.1rem} h1{font-size:1.85rem}h2{margin-top:1.2rem}
      #comp-search,#parcel-form{grid-template-columns:minmax(0,1fr)}
      #comp-search button,#parcel-form button{justify-self:stretch}
      .table{background:transparent;border:0;overflow:visible}
      .table tbody{display:grid;gap:.65rem}.table tr{background:white;border:1px solid var(--line);border-radius:.8rem;padding:.75rem .85rem;overflow-wrap:anywhere}
      .table td,.table th{padding:.35rem 0}.table th{padding-bottom:.55rem;border-bottom:1px solid var(--line)}
    }
    :is(#parcel-imagery,.lead-parcel-imagery){grid-column:1/-1;display:grid;gap:.75rem}
    :is(#parcel-imagery,.lead-parcel-imagery):empty{display:none}
    :is(#parcel-imagery,.lead-parcel-imagery) figure{margin:0;max-width:40rem}
    :is(#parcel-imagery,.lead-parcel-imagery) img{display:block;width:100%;height:auto;aspect-ratio:4/3;border:1px solid var(--line);border-radius:.65rem;background:#eee8f8}
    :is(#parcel-imagery,.lead-parcel-imagery) figcaption{margin-top:.4rem;color:var(--muted);font-size:.875rem}
    .lead-cards{padding:0;list-style:none;display:grid;gap:.65rem}
    .lead-card{padding:.75rem;border:1px solid var(--line);border-radius:.65rem;background:white}
    .lead-card summary{cursor:pointer;font-weight:650;padding:.5rem 0;color:var(--purple)}
    .lead-offer{display:grid;gap:.6rem;grid-template-columns:repeat(2,minmax(0,1fr))}
    .lead-offer label{display:grid;min-width:0;gap:.2rem;font-size:.9rem}
    .lead-offer button,.lead-offer-result{grid-column:1/-1}
    .lead-offer-result{margin:0;white-space:pre-line}
    .reviewed-sales{padding:.75rem;background:#faf8fd;border-radius:.6rem;margin:.75rem 0}
    .reviewed-sales h3,.reviewed-sales p{margin:.35rem 0}.reviewed-sales ul{display:grid;gap:.4rem;list-style:none;padding:0}
    .reviewed-sales li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.15rem .5rem;padding:.5rem 0;border-bottom:1px solid var(--line)}
    .reviewed-sales li span{grid-column:1/-1;font-size:.875rem;color:var(--muted)}
    @media(max-width:520px){.lead-offer{grid-template-columns:minmax(0,1fr)}}
    .buyer-directory{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:.6rem;list-style:none;padding:0}
    .buyer-directory li{padding:.7rem .75rem;border:1px solid var(--line);border-radius:.55rem}
    .buyer-directory a{color:var(--purple);font-weight:700}
    .buyer-directory span,.buyer-directory p{display:block;margin:.2rem 0;color:var(--muted);font-size:.875rem}
  </style>
  <main><header><h1>Draven Real Estate</h1>
    <div class="workspace-actions"><a href="#research-inbox">Review leads</a><a href="#buyer-prospects">Find buyers</a></div>
  </header>
  <nav class="dashboard-nav" aria-label="Dashboard sections"><a href="#research-inbox">Research inbox</a><a href="#lead-inbox">County notices</a><a href="#automation">Automation</a><a href="#property-tools">Property tools</a><a href="#buyer-prospects">Buyers</a><a href="#staged-deals">Staged deals</a></nav>

  <details id="automation" open>
    <summary>Automation</summary>
    <p>County discovery checks for upcoming tax-foreclosure notices and saves them for review.</p>
    <dl class="automation-sources">
      <div><dt>Catawba</dt><dd>${escape(automationStatus(catawba))}</dd></div>
      <div><dt>Gaston</dt><dd>${escape(automationStatus(gaston))}</dd></div>
    </dl>
    <p><a href="https://github.com/deaven55/real-estate-disposition-workflows/actions/workflows/wholestack-county-leads.yml">View run history or run a preview in GitHub</a></p>
  </details>
  ${catawbaInbox}
  ${gastonInbox}
  ${researchInbox(researchRows, csrf, researchResult, aiAvailable)}
  <details>
    <summary>Buyer-first research leads</summary>
    <p>Listings reviewed December 6, 2026. Recheck availability and current asking prices before contacting anyone.</p>
    <ul class="buyer-directory">
      <li><a href="https://www.landsearch.com/properties/1874-johnson-rd-cook-mn-55723/5712567">1874 Johnson Rd, Cook, MN 55723</a><span>Blue Ox Land Co. prospect · 21.5 acres · $68,000 asking</span>
        <p>The county parcel search links 1874 Johnson Rd to parcel 350-0010-02103. The February listing records the same parcel number and reports 21.5 acres sold for $36,500. The December listing reports 21.5 acres at $68,000.</p>
        <p><strong>Hold for price and recorded access.</strong> The asking price is $31,500 above the February sale. A separate 20-acre Cook parcel sold for $35,000 in February. The listings describe road frontage and access, but confirm the recorded right of access, boundary dimensions, and any changes since the sale.</p>
        <p><a href="https://apps.stlouiscountymn.gov/PropertyDetails-EXT/Search/IdSearch/?IdParams.PrclNbr_Cvt=350&amp;IdParams.PrclNbr_Plat=0010&amp;IdParams.PrclNbr_Parcel=02103">County parcel result</a> · <a href="https://www.realtor.com/realestateandhomes-detail/1874-Johnson-Road-Ext_Cook_MN_55723_M97786-35028">February sale and parcel ID</a> · <a href="https://www.coldwellbankerhomes.com/mn/cook/xxxx-w-riek-rd/pid_68649622/">Nearby land sale</a></p></li>
      <li><a href="https://www.redfin.com/IN/Indianapolis/2437-N-Dearborn-St-46218/home/82158682">2437 N Dearborn St, Indianapolis, IN 46218</a><span>Covent Homes prospect · As-is single-family · $64,900 asking</span>
        <p>Indiana and single-family housing fit Covent’s published criteria. Listing sources show 1,392 sq ft of living area and 2,132 sq ft total building area. The MLS places two bedrooms and one bathroom in the basement. Confirm finished area, permits, and bedroom egress before using all five bedrooms in the valuation.</p>
        <h4>Closed-sale references</h4>
        <ul>
          <li><a href="https://www.redfin.com/IN/Indianapolis/2926-N-Gale-St-46218/home/82175327">2926 N Gale St</a> · $148,000, Aug. 7 · updated 3-bed, 1-bath house.</li>
          <li><a href="https://www.realtor.com/realestateandhomes-detail/3320-E-26th-St_Indianapolis_IN_46218_M40313-18976">3320 E 26th St</a> · $156,500, Mar. 16 · renovated 3-bed, 2-bath house with 1,068 sq ft.</li>
          <li><a href="https://www.homes.com/property/3514-e-30th-st-indianapolis-in/fb6tldkcnbl73/">3514 E 30th St</a> · $175,000, Mar. 3 · fully renovated and expanded 4-bed, 2-bath house with 1,404 sq ft.</li>
        </ul>
        <p>The <a href="https://bluprintrealestategroup.com/sold-listing/detail/1200801155/2930-N-Dearborn-ST-Indianapolis-IN">same-street $238,000 sale</a> was a four-unit property and is excluded from the single-family references. The <a href="https://www.homes.com/property/2717-station-st-indianapolis-in/08p0r1q98v0v2/">Station Street as-is sale</a> is context for condition and sale terms.</p>
        <p><strong>Hold for inspection and repair scope.</strong> Ask the listing broker about occupancy, access, the condition of major systems, and the basement. The sale references do not establish an after-repair value for this house.</p>
        <details>
          <summary>Model an offer for the Indianapolis house</summary>
          <p>Enter your own resale and cost assumptions. This calculation does not save an offer or contact a buyer.</p>
          <form class="lead-offer" method="post" action="/lead-review/offer">
            <input type="hidden" name="csrf" value="${csrf}">
            <input type="hidden" name="market" value="46218">
            <input type="hidden" name="kind" value="SFR">
            ${offerFields.map(([key, label]) => `<label>${label} ($)<input name="${key}" type="number" inputmode="decimal" min="0" max="100000000" step="0.01"${key === "fee" ? ' value="10000"' : ""} required></label>`).join("")}
            <label>Seller asking price, if known ($)<input name="sellerAsk" value="64900" type="number" inputmode="decimal" min="0.01" max="100000000" step="0.01"></label>
            <button type="submit" disabled>Calculate and check buyers</button>
            <p role="status" class="lead-offer-result"></p>
          </form>
        </details></li>
    </ul>
  </details>
  <h2 id="property-tools">Property tools</h2>
  <details><summary>Catawba County sale candidates</summary>
    <form id="comp-search" class="draft">
      <label>Comp ZIP <input name="zip" required pattern="[0-9]{5}" inputmode="numeric"></label>
      <label>County building value <select name="kind"><option value="land">No building value</option><option value="improved">Has building value</option></select></label>
      <button type="submit" disabled>Find county sales</button>
      <p class="tool-note">County-validated sales. Check location, condition, and use before relying on a comp.</p>
      <p role="status" id="comp-search-result"></p>
      <ul id="comp-search-list"></ul>
    </form>
  </details>
  <details><summary>North Carolina parcel lookup</summary>
    <form id="parcel-form" class="draft">
      <label>County parcel ID <input name="parcel" required pattern="[0-9]{6,20}" inputmode="numeric"></label>
      <button type="submit" disabled>Look up parcel</button>
      <p role="status" id="parcel-result"></p>
      <div id="parcel-imagery"></div>
      <small>Uses NC OneMap county records. Assessed value and last transfer date are research inputs.</small>
    </form>
  </details>
  <details><summary>Add a deal</summary>
    <form class="draft" method="post" action="/intake">
      <input type="hidden" name="csrf" value="${csrf}">
      <p><label>Street address <input name="street" required maxlength="200"></label></p>
      <p><label>City <input name="city" required maxlength="80"></label></p>
      <p><label>State <input name="state" required minlength="2" maxlength="2" pattern="[A-Za-z]{2}" autocomplete="address-level1" placeholder="State code"></label></p>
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
  <h2 id="buyer-prospects">Buyer prospects</h2>
  ${nationalBuyerDirectory(nonce)}
  <details><summary>Gaston and Catawba shortlist</summary>
    <p>Public acquisition pages. Confirm the buy box, funding, and permission to send deals before adding a prospect to the matching roster.</p>
    <ul class="buyer-directory">
      <li><a href="https://capecoastinvestments.com/">Cape Coast Investments</a><span>House prospect · Charlotte metro</span><p>Its homepage advertises direct purchases. The previous wholesaler page is unavailable. Confirm ZIP coverage and whether it reviews auction opportunities.</p></li>
      <li><a href="https://monthavencapital.com/service-areas/">Monthaven Home Buyers</a><span>House prospect · Ranlo 28054 listed</span><p>Explicitly lists Ranlo and ZIP 28054. Auction interest and deal-specific funds are unconfirmed.</p></li>
      <li><a href="https://www.jandbhomebuyers.net/faq/">J&B Homebuyers</a><span>House and land prospect · Western NC</span><p>Publishes as-is house purchases, manufactured homes with land, and vacant lots. Lists Gastonia and Hickory. Confirm ZIPs, price limits, assignment acceptance, and auction interest. <a href="https://www.jandbhomebuyers.net/contact-us/">Business contact</a></p></li>
      <li><a href="https://therobertszigeti.com/buybox">Robert T. Szigeti</a><span>Published buy box · Charlotte metro</span><p>Infill land and teardowns in 28205, 28206, 28208, and 28216. Land needs N1 or N2 zoning and at least 7,000 sq ft. Fix-and-flip homes in those ZIPs need at least 1,400 sq ft, year built 1970 or later, and ARV under $650,000. Requests a seller or agent conversation before submission. Confirm assignment acceptance and deal-specific funds.</p></li>
      <li><a href="https://formahomebuilder.com/we-buy-land/">Forma Home Builders</a><span>Land buyer · Gaston County</span><p>Solicits buildable residential land from owners, investors, and agents.</p></li>
      <li><a href="https://buy-sell.land/counties/catawba">Buy Sell Land NC LLC</a><span>Land buyer · Catawba County</span><p>Advertises purchases of vacant lots, rural acreage, and infill parcels.</p></li>
      <li><a href="https://www.charlottewholesaleproperties.com/contact-us/">Charlotte Wholesale Properties</a><span>Distribution partner · Charlotte area</span><p>Invites deal partnerships. Confirm coverage, fees, and role for each deal.</p></li>
    </ul>
  </details>
  <details><summary>Buyer qualification draft</summary>
    <article class="draft">
      <label>Editable inquiry
        <textarea rows="6">Hi, this is Robert. I’m building a local buyer list for Gaston County. Do you buy small single-family homes in Ranlo or Gastonia, ZIP 28054? Do you bid at county tax foreclosure auctions yourself? If so, what’s your current purchase range and rehab tolerance, and can you provide current proof of funds through a closing attorney? May I send you county notices that fit?</textarea>
      </label>
      <button type="button" data-copy-draft>Copy message</button> <span role="status"></span>
    </article>
  </details>
  <details><summary>Find more buyers</summary>
    <ul class="buyer-directory">
      <li><a href="https://www.gastongov.com/1124/Property-Records-Search">Gaston Register of Deeds</a><p>Look up recorded purchases and repeat entity names.</p></li>
      <li><a href="https://propwire.com/">PropWire</a><p>Use recent transaction and cash-buyer filters to find leads to verify.</p></li>
      <li><a href="https://metrolinareia.org/about-us/">Metrolina REIA</a><p>Greater Charlotte investor association.</p></li>
      <li><a href="https://www.jointhebuildgroup.com/">B.U.I.L.D. Group</a><p>Charlotte investor meetup with a link to its Facebook group.</p></li>
      <li><a href="https://www.biggerpockets.com/forums/521/topics/1300560-cash-flow-breakfast-club-charlotte-nc-rei-investor-event">BiggerPockets</a><p>Charlotte investor networking and meetups.</p></li>
    </ul>
  </details>
  <h2 id="staged-deals">Staged deals</h2>
  ${message ? `<p role="status">${escape(message)}</p>` : ""}
  <div class="draft deal-filters">
    <label>Search staged deals <input id="deal-search" type="search" placeholder="Street, city, or ZIP"></label>
    <label>Approval status <select id="deal-status"><option value="">All</option><option value="staged">Awaiting approval</option><option value="approved">Approved</option></select></label>
    <label>Filter property type <select id="deal-kind"><option value="">All properties</option><option value="land">Land</option><option value="other">Homes and other properties</option></select></label>
    <label>Sort deals <select id="deal-sort"><option value="recent">Newest first</option><option value="score">Highest score</option><option value="asking">Lowest asking price</option></select></label>
    <div class="deal-filter-footer"><p id="deal-count" role="status"></p>
    <button id="export-deals" type="button" disabled>Export CSV</button></div>
  </div>
  <div class="table" tabindex="0" aria-label="Deal review table"><table><thead><tr>
  <th>Property</th><th>Asking price</th><th>ARV</th><th>Score</th><th>Approval</th>
  </tr></thead><tbody>${rows || '<tr><td colspan="5">No deals available.</td></tr>'}</tbody></table></div>
  ${deals.some((deal) => deal.active) ? `<details><summary>Buyer message drafts for approved deals</summary>
    <p>Copy a draft into your iPhone SMS shortcut and review the recipient and message before sending.</p>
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
          const address = document.createElement("strong");
          address.className = "sale-address";
          address.textContent = row.address && row.address !== "NULL" ? row.address : "Parcel " + row.parcel;
          const price = document.createElement("span");
          price.className = "sale-price";
          price.textContent = dollars.format(row.price);
          const details = document.createElement("span");
          details.className = "sale-meta";
          details.textContent = row.sold + " · " + row.acres + " acres";
          item.append(address, price, details);
          compList.append(item);
        }
      } catch (error) {
        compStatus.textContent = error.message || "County sales unavailable.";
      } finally {
        compButton.disabled = false;
      }
    });
    function renderParcelAerials(data, container) {
      for (const parcel of data.filter(record => record.aerialImageUrl)) {
        const figure = document.createElement("figure");
        const image = document.createElement("img");
        image.alt = "Aerial view near " + (parcel.siteadd || "parcel " + parcel.parno);
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.src = parcel.aerialImageUrl;
        const caption = document.createElement("figcaption");
        caption.textContent = "NC OneMap aerial imagery · Approximate parcel area";
        image.addEventListener("error", () => {
          image.remove();
          caption.textContent = "NC OneMap aerial image is unavailable for this lookup.";
        }, {once:true});
        figure.append(image, caption);
        container.append(figure);
      }
    }
    for (const packet of document.querySelectorAll(".lead-packet")) {
      let loading = false;
      let loaded = false;
      packet.addEventListener("toggle", async () => {
        if (!packet.open || loaded || loading) return;
        loading = true;
        const status = packet.querySelector(".lead-parcel-status");
        status.textContent = "Looking up county parcel…";
        try {
          const pin = packet.dataset.parcel.trim();
          if (!/^[0-9]{6,20}$/.test(pin)) {
            status.textContent = "Check the county notice for the parcel identifier.";
            loaded = true;
            return;
          }
          const params = new URLSearchParams({pin, county:packet.dataset.county});
          const response = await fetch("/parcel?" + params);
          if (!response.ok) throw new Error("Parcel lookup unavailable. Reopen the packet to retry.");
          const parcels = await response.json();
          const parcel = parcels.find(record => String(record.parno).trim() === pin) ??
            (parcels.length === 1 ? parcels[0] : null);
          if (parcel) {
            const reportedValue = parcel.parval > 0 ? new Intl.NumberFormat("en-US", {style:"currency",currency:"USD",maximumFractionDigits:0}).format(parcel.parval) : "";
            status.textContent = ["County parcel " + parcel.parno, parcel.gisacres > 0 ? parcel.gisacres.toFixed(2) + " GIS acres" : "", reportedValue ? "Reported parcel value " + reportedValue : ""].filter(Boolean).join(" · ");
            renderParcelAerials([parcel], packet.querySelector(".lead-parcel-imagery"));
          } else {
            status.textContent = "No unambiguous parcel matched the county notice.";
          }
          loaded = true;
        } catch (error) {
          status.textContent = error.message;
        } finally {
          loading = false;
        }
      });
    }
    const parcelForm = document.querySelector("#parcel-form");
    const parcelButton = parcelForm.querySelector("button");
    const parcelResult = document.querySelector("#parcel-result");
    const parcelImagery = document.querySelector("#parcel-imagery");
    parcelButton.disabled = false;
    parcelForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      parcelButton.disabled = true;
      parcelImagery.replaceChildren();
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
        renderParcelAerials(data, parcelImagery);
      } catch (error) {
        parcelResult.textContent = error.message || "Parcel lookup unavailable.";
      } finally {
        parcelButton.disabled = false;
      }
    });
    for (const button of document.querySelectorAll(".use-reviewed-sales")) {
      button.disabled = false;
      button.addEventListener("click", () => {
        const form = button.closest(".lead-packet").querySelector(".lead-offer");
        form.elements.namedItem("resaleLow").value = button.dataset.low;
        form.elements.namedItem("resaleHigh").value = button.dataset.high;
        const type = form.elements.namedItem("kind");
        if (!type.value) type.value = "SFR";
        form.querySelector(".lead-offer-result").textContent = "";
        button.parentElement.querySelector(".reviewed-sales-status").textContent = "Scenario inputs filled. Add costs and buyer requirements to calculate.";
      });
    }
    for (const form of document.querySelectorAll(".research-ai")) {
      const button = form.querySelector("button");
      const output = form.querySelector(".research-ai-result");
      button.disabled = false;
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        button.disabled = true;
        output.textContent = "Reviewing lead…";
        try {
          const response = await fetch(form.action, {method:"POST", body:new URLSearchParams(new FormData(form))});
          const data = await response.json();
          output.textContent = response.ok ? data.review : data.error;
        } catch {
          output.textContent = "AI review is unavailable. Try again later.";
        } finally {
          button.disabled = false;
        }
      });
    }
    for (const form of document.querySelectorAll(".lead-offer")) {
      const button = form.querySelector("button");
      const result = form.querySelector(".lead-offer-result");
      button.disabled = false;
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        button.disabled = true;
        result.textContent = "Checking offer and buyers…";
        try {
          const response = await fetch(form.action, {method:"POST", body:new URLSearchParams(new FormData(form))});
          if (!response.ok) throw new Error(response.status === 400 ? "Check the ZIP, property type, and estimated amounts." : "Review is unavailable. Reload the dashboard and retry.");
          const data = await response.json();
          const money = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0});
          const offer = data.offer
            ? "Modeled offer range: " + money.format(data.offer.low) + " to " + money.format(data.offer.high) + ". Target fee: " + money.format(data.offer.targetFee) + "."
            : "No positive offer under these assumptions.";
          const buyers = !data.rosterAvailable ? "Buyer roster unavailable."
            : data.buyerPrice === null ? "A positive conservative offer is needed to check buyers."
            : data.matches.length ? "Cash-buyer matches at " + money.format(data.buyerPrice) + ": " + data.matches.join(", ") + "."
            : "No verified cash buyers in the roster fit the ZIP, property type, and price.";
          const atAsk = data.assignmentAtAsk;
          let assignment = "";
          if (atAsk) {
            const target = atAsk.targetFitsLow ? "The target fits the low resale case."
              : atAsk.targetFitsHigh ? "The target only fits toward the high resale case."
              : "The target falls short in both cases.";
            assignment = "\\n" + "Fee room at asking price: " + money.format(atAsk.low) + " to " +
              money.format(atAsk.high) + " before your own expenses. " + target;
          }
          result.textContent = offer + assignment + "\\n" + buyers;
        } catch (error) {
          result.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      });
    }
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

function aerialImageUrl(geometry) {
  const points = (geometry?.rings ?? []).flat().filter(point => Array.isArray(point) &&
    Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (!points.length) return null;
  let [west, south] = points[0];
  let east = west, north = south;
  for (const [x, y] of points) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
  const centerX = (west + east) / 2;
  const centerY = (south + north) / 2;
  const halfHeight = Math.max(48, (north - south) * 0.62, (east - west) * 0.465);
  const halfWidth = halfHeight * 4 / 3;
  const url = new URL("https://services.nconemap.gov/secure/rest/services/Imagery/Orthoimagery_Latest/ImageServer/exportImage");
  url.search = new URLSearchParams({
    bbox: [centerX - halfWidth, centerY - halfHeight, centerX + halfWidth, centerY + halfHeight].join(","),
    bboxSR: "3857", imageSR: "3857", size: "640,480", format: "jpg", f: "image",
  });
  return url.href;
}

export async function handleReview(request, response, {host, allowedHosts, allowedOrigins, remoteOrigin, csrf, convex, countySales, buyerRoster = async () => null, research = null, screenResearch = null}) {
  response.setHeader("Cache-Control", "no-store");
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
  response.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src https://services.nconemap.gov; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'`);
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
      const county = url.searchParams.get("county");
      const json = (status, value) => response.writeHead(status, {"Content-Type":"application/json"}).end(JSON.stringify(value));
      if (!/^[0-9]{6,20}$/.test(pin)) return json(400, {error:"Enter a numeric parcel ID."});
      if (county && !["Catawba", "Gaston"].includes(county)) return json(400, {error:"Unsupported notice county."});
      const endpoint = new URL("https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query");
      endpoint.search = new URLSearchParams({
        f:"json", where:"(parno = '" + pin + "' OR altparno = '" + pin + "')" +
          (county ? " AND UPPER(cntyname) = '" + county.toUpperCase() + "'" : ""),
        outFields:"parno,siteadd,scity,cntyname,gisacres,parval,saledate",
        returnGeometry:"true", outSR:"3857", maxAllowableOffset:"1", resultRecordCount:"8",
      });
      try {
        const upstream = await fetch(endpoint, {signal:AbortSignal.timeout(10000)});
        const result = await upstream.json();
        if (!upstream.ok || !Array.isArray(result.features)) throw new Error("Invalid response");
        return json(200, result.features.map((feature) => ({
          ...feature.attributes, aerialImageUrl: aerialImageUrl(feature.geometry),
        })));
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
      const [deals, catawba, gaston, researchRows] = await Promise.all([
        convex("staging:listReviewDeals", {}),
        convex("leadDiscovery:catawba", {}).catch(() => null),
        convex("leadDiscovery:gaston", {}).catch(() => null),
        research ? research.list().catch(() => null) : null,
      ]);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return response.end(page(deals, url.searchParams.has("approved") ? "Deal approved." : url.searchParams.has("staged") ? "Deal saved to the queue." : "", nonce, csrf, catawba, gaston, researchRows, url.searchParams.get("research"), Boolean(screenResearch)));
    }
    const researchPost = ["/research/save", "/research/status", "/research/ai-screen"].includes(url.pathname);
    if (request.method === "POST" && (researchPost || ["/approve", "/intake", "/lead-review/offer"].includes(url.pathname))) {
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
        if (body.length > (researchPost ? 8192 : 2048)) return response.writeHead(413).end();
      }
      const form = new URLSearchParams(body);
      if (form.get("csrf") !== csrf) return response.writeHead(403).end("Approval form expired. Reload the queue and retry.");
      if (url.pathname === "/research/ai-screen") {
        const json = (status, body) => response.writeHead(status, {"Content-Type":"application/json"}).end(JSON.stringify(body));
        const id = Number(form.get("id"));
        if (!Number.isSafeInteger(id) || id < 1) return json(400, {error:"Choose a saved research lead."});
        if (!research || !screenResearch) return json(503, {error:"AI review is unavailable."});
        try {
          const lead = await research.find(id);
          if (!lead) return json(404, {error:"Research lead was not found."});
          const review = await screenResearch(lead);
          if (!review) return json(502, {error:"AI review returned no result. Try again."});
          return json(200, {review});
        } catch {
          return json(503, {error:"AI review is unavailable. Try again later."});
        }
      }
      if (researchPost) {
        const redirect = result => response.writeHead(303, {Location:"/?research=" + result + "#research-inbox"}).end();
        if (!research) return redirect("unavailable");
        try {
          if (url.pathname === "/research/save") {
            const lead = researchLead(form);
            if (!lead) return redirect("invalid");
            return redirect(await research.save(lead) ? "saved" : "duplicate");
          }
          const id = Number(form.get("id"));
          const previous = form.get("previous");
          const status = form.get("status");
          if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(researchStatuses, status) ||
              !Object.hasOwn(researchStatuses, previous)) return redirect("invalid");
          return redirect(await research.updateStatus(id, previous, status) ? "updated" : "stale");
        } catch { return redirect("unavailable"); }
      }
      if (url.pathname === "/lead-review/offer") {
        const result = reviewOffer(form, await buyerRoster().catch(() => null));
        if (!result) return response.writeHead(400).end("Invalid offer inputs");
        return response.writeHead(200, {"Content-Type":"application/json"}).end(JSON.stringify(result));
      }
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
    return response.writeHead(404).end();
  } catch {
    return response.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }).end("Convex could not complete the request. Return to Staged Deals and retry.");
  }
}
