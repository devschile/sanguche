import type { MetadataRoute } from 'next';
import { SUPPORTED_YEARS } from '@/types';

const BASE_URL = 'https://sanguche.devschile.cl';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: `${BASE_URL}/`,
      changeFrequency: 'weekly',
      priority: 1,
    },
    ...SUPPORTED_YEARS.map((year) => ({
      url: `${BASE_URL}/${year}`,
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    })),
  ];
}
