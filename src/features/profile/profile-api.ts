import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import type { components } from '@/api/schema';
import { useAuthStore } from '@/features/auth/auth-store';
import type { User } from '@/features/auth/session-storage';

type UpdateMeBody = components['schemas']['UpdateMeDto'];

export const ME_QUERY_KEY = ['me'] as const;

/**
 * GET /me, saved to the device. A late reply for someone who signed out
 * meanwhile isn't saved: setUser() only takes the signed-in user's details.
 */
export async function refreshMe(): Promise<User> {
  const { data, error, response } = await api.GET('/api/v1/me');
  if (!data) throw toApiError(error, response);
  await useAuthStore.getState().setUser(data);
  return data;
}

/**
 * Refreshes the signed-in user from GET /me. Screens read the user from the
 * auth store, which works offline; this query only keeps that copy current.
 */
export function useRefreshMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: refreshMe });
}

/** PATCH /me with only the fields that changed. */
export async function updateMe(body: UpdateMeBody): Promise<User> {
  const { data, error, response } = await api.PATCH('/api/v1/me', { body });
  if (!data) throw toApiError(error, response);
  // Someone else may have signed in meanwhile: the cache is theirs then.
  if (await useAuthStore.getState().setUser(data)) {
    queryClient.setQueryData(ME_QUERY_KEY, data);
    // Your public profile (with the counts) shows the new name too.
    void queryClient.invalidateQueries({ queryKey: ['profile', data.id] });
  }
  return data;
}

export function useUpdateMe() {
  return useMutation({ mutationFn: updateMe });
}
