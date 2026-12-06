import { z } from 'zod';

/** What a channel is, in the owner's words (ADR 0030): free text, and the length of its videos. */

/** Room for the longest content written before the channel had one text. */
export const ABOUT_MAX = 12_000;
export const MINUTES_MAX = 180;

export const channelNameSchema = z.string().trim().min(1).max(100);
export const aboutSchema = z.string().trim().max(ABOUT_MAX);
export const minutesSchema = z.number().int().min(1).max(MINUTES_MAX);

export interface VideoLength {
  durationMinMinutes: number;
  durationMaxMinutes: number;
}

/** The length of a channel that was given none: a Short, or the long-video range of Settings. */
export function defaultLength(s: { videoFormat: string; longMinMinutes: number; longMaxMinutes: number }): VideoLength {
  return s.videoFormat === 'short' ? { durationMinMinutes: 1, durationMaxMinutes: 1 } : { durationMinMinutes: s.longMinMinutes, durationMaxMinutes: s.longMaxMinutes };
}
