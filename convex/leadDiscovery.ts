import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";

export const notice = v.object({
  key: v.string(), address: v.string(), parcel: v.string(), auctionDate: v.string(),
  startingBid: v.string(), sourceUrl: v.string(), caseNumber: v.string(),
});

export const replaceCatawba = internalMutation({
  args: { records: v.array(notice) },
  handler: async (ctx, { records }) => {
    if (records.length > 250 || new Set(records.map(record => record.key)).size !== records.length ||
        records.some(record => !record.key.startsWith("nc:catawba:tax-foreclosure:") ||
          !/^\d{4}-\d{2}-\d{2}$/.test(record.auctionDate) ||
          record.sourceUrl !== "https://www.catawbacountync.gov/county-services/tax/online-search/search-foreclosure-sales/" ||
          Object.values(record).some(value => value.length > 1000))) {
      throw new Error("Invalid county snapshot");
    }
    const current = await ctx.db.query("leadDiscoverySnapshots")
      .withIndex("by_source", q => q.eq("source", "nc:catawba:tax-foreclosure")).unique();
    const value = { source: "nc:catawba:tax-foreclosure", records, checkedAt: Date.now() };
    if (current) await ctx.db.replace(current._id, value);
    else await ctx.db.insert("leadDiscoverySnapshots", value);
    return { accepted: records.length };
  },
});

export const catawba = internalQuery({
  args: {},
  handler: async ctx => ctx.db.query("leadDiscoverySnapshots")
    .withIndex("by_source", q => q.eq("source", "nc:catawba:tax-foreclosure")).unique(),
});

export const replaceGaston = internalMutation({
  args: { records: v.array(notice) },
  handler: async (ctx, { records }) => {
    if (records.length > 250 || new Set(records.map(record => record.key)).size !== records.length ||
        records.some(record => !record.key.startsWith("nc:gaston:tax-foreclosure:") ||
          !/^\d{4}-\d{2}-\d{2}$/.test(record.auctionDate) ||
          record.sourceUrl !== "https://www.gastongov.com/669/Tax-Foreclosure-Sales" ||
          Object.values(record).some(value => value.length > 1000))) {
      throw new Error("Invalid county snapshot");
    }
    const current = await ctx.db.query("leadDiscoverySnapshots")
      .withIndex("by_source", q => q.eq("source", "nc:gaston:tax-foreclosure")).unique();
    const value = { source: "nc:gaston:tax-foreclosure", records, checkedAt: Date.now() };
    if (current) await ctx.db.replace(current._id, value);
    else await ctx.db.insert("leadDiscoverySnapshots", value);
    return { accepted: records.length };
  },
});

export const gaston = internalQuery({
  args: {},
  handler: async ctx => ctx.db.query("leadDiscoverySnapshots")
    .withIndex("by_source", q => q.eq("source", "nc:gaston:tax-foreclosure")).unique(),
});
