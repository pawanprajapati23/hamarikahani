# Hamari Kahani (`hamarikahani.in`)

A modern, fast, static Indian entertainment, Bollywood buzz, and viral pop-culture website built with **Astro**, **TypeScript**, and **Tailwind CSS**, deployable on **Cloudflare Pages** with direct **Cloudflare R2** image uploads via `/admin`.

## Project Structure

```text
hamarikahani/
├── functions/api/
│   ├── upload-image.ts           # Cloudflare Pages Function: uploads 1200x675 WebP directly to R2
│   └── verify-admin.ts           # Cloudflare Pages Function: verifies ADMIN_PASSWORD & R2 binding
├── public/
│   ├── _headers                  # Cloudflare Pages security & cache headers
│   ├── favicon.svg               # HK crimson brand favicon
│   ├── robots.txt                # Disallows /admin/ and /api/, links sitemap
│   └── images/posts/             # Local/default post images (.webp)
├── src/
│   ├── components/
│   │   ├── AdBanner.astro        # Monetag / Adsterra placeholder (header, sidebar, in-article)
│   │   ├── Footer.astro          # Footer with latest stories, quick links & social icons
│   │   ├── Header.astro          # Sticky header, mobile menu, search modal & header ad slot
│   │   ├── PostCard.astro        # Responsive article card with R2/fallback <Image>
│   │   ├── SEO.astro             # Meta tags, Open Graph, Twitter cards & JSON-LD
│   │   └── Sidebar.astro         # Sticky sidebar: Trending Now, Popular Topics (#tags) & AdBanner
│   ├── config/site.ts            # Site metadata, nav links & R2 public URL config
│   ├── content/posts/            # Markdown (.md) & MDX (.mdx) posts (served at /<slug>/)
│   ├── layouts/BaseLayout.astro  # Shared page shell
│   ├── pages/
│   │   ├── index.astro           # Homepage (Hero + tag filters + 3-col grid + Sticky Sidebar)
│   │   ├── [slug].astro          # Root-level single post page (hamarikahani.in/<slug>/)
│   │   ├── admin.astro           # Password-protected /admin R2 Media Manager (noindex)
│   │   ├── about.astro           # About page
│   │   ├── contact.astro         # Contact page
│   │   ├── privacy.astro         # Privacy Policy
│   │   ├── 404.astro             # Custom 404 page
│   │   └── search.json.ts        # Static JSON search index
│   ├── styles/global.css         # Tailwind v4 theme tokens & typography
│   ├── utils/posts.ts            # Post sorting, R2 image resolver, reading time & tag helpers
│   └── content.config.ts         # Astro Content Collection schema
└── astro.config.mjs              # Static output, MDX, Sitemap (excluding /admin) & Tailwind Vite plugin
```

## Publishing Workflow (GitHub + R2 `/admin`)

1. Write your post directly on GitHub in `src/content/posts/your-post-slug.md` (you can omit `image`!).
2. Push/commit to GitHub — Cloudflare Pages auto-builds the static site and exposes the post at `https://hamarikahani.in/your-post-slug/`.
3. Open `https://hamarikahani.in/admin/`, sign in with your `ADMIN_PASSWORD`, and upload any `.jpg`/`.png`/`.webp` image next to the post.
4. The admin panel automatically resizes/crops it to **1200×675 `.webp`** in your browser and uploads it straight to Cloudflare R2 at `posts/your-post-slug.webp`.

## Cloudflare Pages Setup

1. **Build settings:**
   - Build command: `npm run build`
   - Build output directory: `dist`
2. **Environment variables** (Pages → Settings → Environment variables):
   - `NODE_VERSION` = `22.24.0`
   - `PUBLIC_R2_URL` = `https://media.hamarikahani.in` *(your public R2 custom domain)*
   - `R2_PUBLIC_URL` = `https://media.hamarikahani.in` *(used by `/api/upload-image` response)*
   - `ADMIN_PASSWORD` = `<your-strong-admin-password>`
3. **R2 Binding** (Pages → Settings → Functions → R2 bucket bindings):
   - Variable name: `MEDIA_BUCKET` → select your R2 bucket.
