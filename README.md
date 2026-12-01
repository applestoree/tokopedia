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

Edit `AIRTABLE_CONFIG.API_KEY` near the top of `src/App.tsx` and replace `PASTE_NEW_AIRTABLE_PAT_HERE` with a newly generated Airtable Personal Access Token. Restrict the token to only the required base and the `data.records:read` and `data.records:write` scopes.

This is a public static frontend. The admin page has no server-side authentication, and any API key embedded in the frontend bundle can be inspected and used by visitors. A token with `data.records:write` therefore allows anyone who obtains it to add, edit, or delete records in the permitted base. Do not use a production write token in this public frontend unless you accept that risk. The secure alternative is a backend/proxy with server-side secrets and authenticated admin access. Do not reuse a token that has already been exposed; revoke/rotate it in Airtable first.
