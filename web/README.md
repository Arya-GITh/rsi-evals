# ImproverBench results site

Static, interactive results site. The plan, chart list, theme and hosting decisions are in
[PLAN.md](PLAN.md).

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # schema, scoring rules, URL state
npm run build    # static site in dist/
```

The overview shows the real results of the December 5, 2026 runs, kept in
`src/data/realRuns.ts` and `src/data/upliftComparison.ts`. The earlier mock results are now only a
test fixture (`src/test-fixtures/mock-results.json`) for the scoring code.

Every view setting (models shown or pinned, filters, axes, overlays) is in the URL, so "Share
view" copies a link to the exact chart.
