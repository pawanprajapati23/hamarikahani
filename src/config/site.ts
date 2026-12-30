export const SITE = {
  name: 'Hamari Kahani',
  tagline: 'Bollywood, Drama & Unfiltered Buzz',
  domain: 'hamarikahani.in',
  url: 'https://hamarikahani.in',
  description:
    'Your daily dose of Bollywood controversies, celebrity gossip, social media drama, box office buzz, and viral Indian entertainment stories.',
  email: 'editorial@hamarikahani.in',
  defaultPostImage: '/images/posts/default-post.webp',
  defaultOgImage: '/images/posts/awards-walkout-controversy.webp',
  // Set PUBLIC_R2_URL (e.g. https://media.hamarikahani.in) in Cloudflare Pages env vars
  r2PublicUrl: (import.meta.env.PUBLIC_R2_URL ?? '').replace(/\/$/, ''),
  locale: 'en_IN',
  twitterHandle: '@hamarikahani_in',
} as const;

export const NAV_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'About', href: '/about/' },
  { label: 'Contact', href: '/contact/' },
] as const;

export const SOCIAL_LINKS = [
  { label: 'Instagram', href: 'https://instagram.com/hamarikahani.in', icon: 'instagram' },
  { label: 'X (Twitter)', href: 'https://x.com/hamarikahani_in', icon: 'twitter' },
  { label: 'YouTube', href: 'https://youtube.com/@hamarikahani', icon: 'youtube' },
  { label: 'Facebook', href: 'https://facebook.com/hamarikahani.in', icon: 'facebook' },
] as const;
