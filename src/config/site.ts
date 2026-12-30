export const SITE = {
  name: 'Hamari Kahani',
  tagline: 'Bollywood, Drama & Unfiltered Buzz',
  domain: 'hamarikahani.in',
  url: 'https://hamarikahani.in',
  description:
    'Hamari Kahani brings trending Bollywood news, viral social media stories, pop culture, and entertainment updates for Indian readers.',
  owner: 'Pawan Prajapati',
  email: 'Hamarikahanihai@gmail.com',
  defaultPostImage: '/images/posts/default-post.webp',
  defaultOgImage: '/images/posts/default-post.webp',
  // Set PUBLIC_R2_URL (e.g. https://media.hamarikahani.in) in Cloudflare Pages env vars
  r2PublicUrl: (import.meta.env.PUBLIC_R2_URL ?? '').replace(/\/$/, ''),
  locale: 'en_IN',
} as const;

export const NAV_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about/' },
  { label: 'Contact', href: '/contact/' },
] as const;
