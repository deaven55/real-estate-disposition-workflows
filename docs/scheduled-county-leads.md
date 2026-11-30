# Scheduled county lead discovery

WholeStack imports upcoming notices from Catawba County's official tax foreclosure page. The job skips past auctions, deduplicates by county case and parcel identifiers, and replaces the current notice snapshot only after a successful source read. The private dashboard shows the last successful check under **Needs Review**. An empty successful check means the county source yielded no current notices. County starting bids are preserved as published.

## Deploy

1. Deploy the additive Convex schema and functions with the private dashboard release. Review schema differences against the target deployment first.
2. Set a random dedicated `WHOLESTACK_LEAD_INGEST_TOKEN` of at least 32 characters in Convex and as a GitHub Actions secret of the same name. Set repository variable `WHOLESTACK_LEAD_CONVEX_URL` to the target deployment's HTTPS Convex HTTP actions origin.
3. Put `scripts/discover-catawba-leads.py` and `.github/workflows/wholestack-county-leads.yml` on the repository default branch. The daily trigger uses 12:23 UTC and GitHub may start it later.
4. Run the workflow manually in preview mode to check source availability. Then run it with preview off and confirm the dashboard shows a fresh successful check. Refresh the dashboard if already open.

Each row links back to the original source through the county link and includes the case number and parcel reference. The discovery job writes only the review snapshot. Deal intake, approval, and any communication are operator actions.
