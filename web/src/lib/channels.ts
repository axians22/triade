import { api } from './api.ts';
import type { Channel, ChannelPage } from './types.ts';

/** Every channel, read page by page: for a choice that must offer them all. */
export async function allChannels(): Promise<Channel[]> {
  const found: Channel[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = await api<ChannelPage>('GET', `/channels?page=${page}&pageSize=100`);
    found.push(...items);
    if (items.length === 0 || found.length >= total) return found;
  }
}
