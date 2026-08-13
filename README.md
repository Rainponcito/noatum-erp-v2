This is a [Next.js](https://nextjs.org) project. Backend de datos: **Supabase (PostgreSQL)**. Almacenamiento de fotos/evidencias: **Cloudflare R2**.

## Configuración inicial (Supabase + R2)

1. **Base de datos** — en tu proyecto de Supabase, abre el SQL Editor y ejecuta, en este orden:
   - `supabase/schema.sql` (crea las tablas, índices, RLS y datos por defecto)
   - `supabase/data_seed.sql` (carga los datos reales migrados desde el SQLite original)
2. **Variables de entorno** — copia `.env.example` a `.env.local` y completa:
   - `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys)
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` (Cloudflare → R2 → Manage API Tokens)
3. **Fotos ya existentes** (opcional, solo si vienes de la base SQLite con `public/uploads/` poblado):
   ```bash
   node --env-file=.env.local scripts/migrate-legacy-photos-to-r2.mjs
   ```

## Getting Started

First, run the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js. Recuerda cargar las mismas variables de entorno de `.env.local` en el proyecto de Vercel (Settings → Environment Variables).

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
