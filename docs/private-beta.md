# WholeStack private beta

Use the private Codespaces dashboard to try the workflow with the staged fictional QA parcel. Filter by Land, choose Screen deal, review costs, and download the filtered CSV. Use an already approved QA record to practice editing and copying a buyer message.

## What is ready

- Manual intake for homes and land, duplicate-address handling, review and approval.
- Sale proceeds, cost-based offer limits, and manual land comps.
- Queue search, status and property filters, sorting, filtered CSV, and editable drafts.
- Manual iPhone outreach through the existing WholeStack Test SMS shortcut.

Market data, closed sales, and buyer contacts are entered manually. The checklist stays in the browser used to review the parcel. The QA records are fictional. Use them for practice and leave outreach off.

## Restart

From the review branch in the existing authenticated Codespace, run:

```sh
npm run review:private
```

The command prints the dashboard link. In the Ports pane, verify port 4173 is Private. For a fresh checkout, follow [deal review setup](deal-review.md) first. The dashboard requires a running Codespace and access to the configured Convex development deployment. The n8n workflow templates have a separate restore procedure in the same setup guide.

## Catawba County sale candidates

Rebuild the local index with the county's published CSV:

```sh
curl -fL https://gis.catawbacountync.gov/DataWarehouse/csv/catco_pa.csv -o /tmp/ws-catawba-sales.csv
python3 scripts/index-catawba-sales.py /tmp/ws-catawba-sales.csv /tmp/wholestack-catawba-index.json
```

The dashboard reads this index on request. You can set WHOLESTACK_COUNTY_SALES to a different index path. The index stores recent sales marked VALID SALE and excludes owner and mailing information. Zero building value is a screening filter. It does not establish whether the parcel had improvements at sale or whether the land can be built on.

## Cloudflare Worker migration

The Worker shares the dashboard renderer and routes with Codespaces. The provided Wrangler configuration starts with its public route and preview URLs disabled. Before enabling a production URL, protect it with Cloudflare Access and restrict the policy to the operator. The Worker also requires a Cloudflare-verified identity that matches WHOLESTACK_OPERATOR_EMAIL. Set WHOLESTACK_REVIEW_ORIGIN to the exact HTTPS dashboard origin and WHOLESTACK_REVIEW_CONVEX_URL to the Convex HTTP actions origin. Store the same dedicated WHOLESTACK_REVIEW_TOKEN as a secret in Convex and the Worker. The county sales feature reads the catawba-sales JSON key from the optional COUNTY_SALES KV binding.

## Private research inbox

Create a D1 database and apply `scripts/research-inbox.sql` once. Bind that database only to the private review Worker under `RESEARCH_DB`. The inbox uses the existing operator Access check and form origin validation. The Codespaces renderer shows an unavailable state until it has a compatible research adapter. The staging queue continues to require an asking price and resale estimate. Research entries are deduplicated by state, ZIP and normalized street address.
