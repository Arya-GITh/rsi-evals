# ImproverBench results site

Static, interactive results site. The plan, chart list, theme and hosting decisions are in
[PLAN.md](PLAN.md).

```bash
npm install
npm run mock     # write mock public/data/results.json
npm run dev      # http://localhost:5173
npm test         # schema, scoring rules, URL state
npm run build    # static site in dist/
```

The site reads one file, `public/data/results.json`. Its shape is `src/data/types.ts`, checked by
`schema/results.schema.json`. Until real runs exist it holds mock data (`meta.mock: true`, shown
as a banner). The scoring rules the mock uses (`src/data/scoring.ts`) must match the Python
exporter's.

Every view setting (models shown or pinned, filters, axes, overlays) is in the URL, so "Share
view" copies a link to the exact chart.
