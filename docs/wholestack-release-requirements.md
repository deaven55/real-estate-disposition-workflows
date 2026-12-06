# WholeStack release requirements

WholeStack supports nationwide research. Each market needs its own verified source coverage and transaction rules before the app can enable automated outreach or a contract workflow.

| Workflow | Required evidence or control |
|---|---|
| Discovery | Add licensed feeds or county-specific sources for tax delinquency, foreclosure, forfeiture and probate. Keep the source link, parcel ID, event date, record freshness and eligibility status. Treat seller motivation as unconfirmed until supported. Deduplicate and score overlapping lead signals. |
| Property evidence | Track source type and date for photos, public aerial imagery, parcel boundaries and sold records. Embed MLS photos only under the applicable feed permission or use authorized uploads. Give the operator a listing link where redistribution rights are absent. |
| Underwriting | Keep closed-sale prices, sale dates, comp differences, repair scope and a low/high resale scenario. Calculate the maximum seller price and modeled room for the operator’s assignment target after expenses and buyer profit. For land, track recorded access, zoning, utilities, and usable acreage. |
| Buyer research | Prioritize recent recorded purchases, published submission channels, investor associations, and group participation allowed by the group. Capture ZIPs, property type, price, timing, structure, contact preference, and dated proof of funds. Keep public prospects in the directory while verification is pending. |
| Outreach | Draft as a professional wholesaler. Use approved sender identities and recorded contact preferences. Track replies and stop follow-up on refusal or opt-out. Keep email, phone and text delivery inactive until their provider and reply handling pass testing. |
| Contracts | Track state, deal type, contract version, attorney review, disclosures, purchase and assignment documents, deadlines, signature status and executed PDFs. The operator signs. Market review must distinguish research from marketing and contract execution. |
| Automation | Use versioned, bounded jobs for discovery, evidence, underwriting, buyer research and draft preparation. Show runs, source freshness, failures, retries and review items on the dashboard. Use stable record IDs so repeats do not create duplicate leads or messages. |

## Source and workflow references

- [BatchLeads cash buyer search](https://batchleads.io/properties/cash-buyer) and [XLeads product workflow](https://xleads.com/) describe useful patterns for lead filtering, comp review, buyer search and disposition.
- [Zillow Bridge MLS data](https://www.zillowgroup.com/developers/api/mls-broker-data/mls-listings/) and [Redfin terms](https://www.redfin.com/about/terms-of-use) inform listing access and reuse permissions. [ATTOM property data](https://www.attomdata.com/solutions/delivery/property-data-api/) is a candidate for recorded sales and property facts.
- [Oregon Real Estate Agency wholesaling overview](https://www.oregon.gov/rea/newsroom/pages/2024-oren-j/property-wholesaling-law-rule-overview.aspx) and [Ohio Revised Code 5301.95](https://codes.ohio.gov/ohio-revised-code/section-5301.95) illustrate separate market-specific requirements. Capture the law, effective date, property type, transaction role and reviewer for each approved workflow.
- [FTC email guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) and [Twilio messaging onboarding](https://help.twilio.com/hc/en-us/articles/11847054539547-A2P-10DLC-Campaign-Approval-Requirements) inform provider setup and opt-out handling.
