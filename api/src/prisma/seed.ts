import type { PrismaClient } from '../generated/prisma/client.js';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults.js';

export const SETTINGS_ID = 1;

/** Creates the single settings row with the defaults; an existing row (admin edits) is left untouched. */
export async function seedSettings(prisma: Pick<PrismaClient, 'settings'>): Promise<void> {
  await prisma.settings.upsert({
    where: { id: SETTINGS_ID },
    create: {
      id: SETTINGS_ID,
      ...DEFAULT_SETTINGS,
      aiProviderOrder: [...DEFAULT_SETTINGS.aiProviderOrder],
      discoverySeeds: [...DEFAULT_SETTINGS.discoverySeeds],
      discoveryLanguages: [...DEFAULT_SETTINGS.discoveryLanguages],
    },
    update: {},
  });
}
