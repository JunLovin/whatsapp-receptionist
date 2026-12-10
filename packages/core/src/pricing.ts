import type { MessageCategory } from './domain.ts';

export const META_MESSAGE_USD: Record<MessageCategory, number> = {
  marketing: 0.074,
  utility: 0.0113,
  authentication: 0.0113,
  service: 0.0113,
};
