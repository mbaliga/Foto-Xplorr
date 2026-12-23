# Fotoz online

The web version of Fotoz: a gallery, viewer, light editor and photo tools that run entirely inside the browser. There is no server. Photos are never uploaded, and the page asks no other address for anything.

```bash
npm install
npm run dev        # while working on it
npm run build      # type check, dist/, offline script, size report
npm test           # unit tests
npm run test:e2e   # Chrome and WebKit, on a built dist/ (npx playwright install webkit first)
```
