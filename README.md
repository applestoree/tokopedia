# Tokopedia Clone

React + Vite + React Router application configured for GitHub Pages.

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## GitHub Pages

The Vite base path is configured as `/tokopedia/`. React Router uses `HashRouter`, so routes work without server-side rewrite support:

- `/#/checkout`
- `/#/admin`
- `/#/<product-slug>`

Pushes to `main` run the GitHub Actions deployment workflow. In repository Settings → Pages, select **GitHub Actions** as the build and deployment source.

## Airtable configuration

Edit `AIRTABLE_CONFIG.API_KEY` near the top of `src/App.tsx` and replace `PASTE_NEW_AIRTABLE_PAT_HERE` with a newly generated Airtable Personal Access Token. Restrict the token to only the required base and read scopes.

This is a public static frontend. Any API key embedded in the frontend bundle can be inspected by visitors. Do not reuse a token that has already been exposed; revoke/rotate it in Airtable first.
