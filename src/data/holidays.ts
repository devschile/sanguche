import holidays2027Raw from '../../data/holidays/2027.json';
import holidays2028Raw from '../../data/holidays/2028.json';
import usOverlay2027Raw from '../../data/overlays/us-2027.json';
import usOverlay2028Raw from '../../data/overlays/us-2028.json';
import {
  HolidayDatasetSchema,
  RemoteOverlayDatasetSchema,
  type HolidayDataset,
  type RemoteOverlayDataset,
  type RemotePackId,
  type SupportedYear,
} from '@/types';

const HOLIDAY_DATASETS: Record<SupportedYear, HolidayDataset> = {
  2027: HolidayDatasetSchema.parse(holidays2027Raw),
  2028: HolidayDatasetSchema.parse(holidays2028Raw),
};

const US_OVERLAY_DATASETS: Record<SupportedYear, RemoteOverlayDataset> = {
  2027: RemoteOverlayDatasetSchema.parse(usOverlay2027Raw),
  2028: RemoteOverlayDatasetSchema.parse(usOverlay2028Raw),
};

export function getHolidayDataset(year: SupportedYear): HolidayDataset {
  return HOLIDAY_DATASETS[year];
}

export function getRemoteOverlayDataset(
  year: SupportedYear,
  pack: RemotePackId,
): RemoteOverlayDataset | null {
  if (pack === 'none') {
    return null;
  }
  return US_OVERLAY_DATASETS[year];
}
