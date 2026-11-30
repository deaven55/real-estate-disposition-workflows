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
