# AFTERTRACE frontend

Next.js 16 app for AFTERTRACE. See the [project README](../README.md) for setup, environment variables and deployment.

```bash
npm install
cp .env.example .env.local   # BACKEND_URL=http://127.0.0.1:8000
npm run dev
```

Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test:e2e` (browser smoke test; needs the backend and `npm run start` running).
