'use client';
import { LIVE } from '../supabase/client';
import { useDemoBackend } from './demo';
import { useLiveBackend } from './live';

/** Live when Supabase env vars are set, demo otherwise. The choice is fixed at build time, so hook order never changes. */
export const useBackend = LIVE ? useLiveBackend : useDemoBackend;
export type { Backend } from './types';
