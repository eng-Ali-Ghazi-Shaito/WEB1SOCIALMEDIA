This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Run the release tests

Use local PostgreSQL with the `pg_trgm` extension available and a role that can create disposable databases. The build uses the project's normal environment configuration. From PowerShell, replace the example connection with your local credentials.

```powershell
npm ci
npm run build
npx playwright install chromium
$env:E2E_POSTGRES_URL = 'postgresql://qa:YOUR_LOCAL_PASSWORD@127.0.0.1:5432/postgres'
npm run test:e2e
```

The runner creates a randomly named database, applies the migrations, seeds test users, runs Vitest and Playwright, then drops that database. Keep ports 3483 and 3484 free. Rebuild after changing application code so the browsers exercise the current production build. To use an installed Google Chrome, set `$env:E2E_CHROME_CHANNEL = 'chrome'` and skip the Chromium download.

The browser tests cover signup, email-code verification, password reset, private pages, uploading and liking photos, search, follow and live chat across two signed-in browsers. They run at desktop and phone sizes with real PostgreSQL, HTTP routes and Socket.IO. Local mail and storage fixtures supply verification codes and serve uploaded photos. Login allows five attempts per client IP in each one-hour window. A live inbox and a real phone photo are the final deployment checks.

## Repeat a signup during QA

To reuse an existing account, log in or use Forgot password. To repeat signup from scratch, run the following command from the project directory with your test address:

```powershell
npm run db:reset-test-user -- "you@example.com"
```

The preview reads the configured `DATABASE_URL` and displays the database host, account ID, username, and post and conversation counts. Check the database and account before running the deletion:

```powershell
npm run db:reset-test-user -- "you@example.com" delete "ID-FROM-PREVIEW"
```

This permanently removes the account. Database cascades also remove its posts, likes, follows, notifications, verification codes, sessions, and conversations including the other participant's messages. Photo objects remain in storage. Sign out of the old account before repeating signup. For mock users in a disposable development database, the existing seed is `npx prisma db seed --config prisma7.config.ts`; it sets known passwords.

## Empty the Railway app database

Preview the configured Railway database and current app-data counts first:

```powershell
npm run db:reset-app-data
```

To clear all user accounts and their related app records, while preserving the schema and migration history:

```powershell
npm run db:reset-app-data -- --confirm-empty-app-data
```

This reset is restricted to the Railway public database named `railway`. It removes uploaded-image references from the database, but leaves image files in Supabase storage.

## Application monitoring

See [WEB1 Social Media Monitoring](docs/monitoring.md) for the Kibana dashboard, local access, and setup on another Elastic deployment.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
