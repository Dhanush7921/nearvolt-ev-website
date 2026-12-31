// Profile details of the signed-in person, kept in the private Google Sheet ("User Profiles" tab).
// The request carries a short-lived Firebase ID token. Code.gs checks it with Google and takes the user ID and email
// from the token, so nobody can read or change another person's row. The token is never written to the sheet.
import { useEffect, useState } from 'react';
import { site } from '../config/site';
import { getIdToken } from './auth';
import { callScript, looksSensitive, SENSITIVE_MESSAGE } from './leads';

export const ROLES = ['Driver', 'Host', 'Driver and host'];
export type ProfileInput = { name: string; phone: string; city: string; vehicleType: string; vehicleModel: string; connector: string; role: string };
export type Profile = ProfileInput & { status: string };
export type ProfileState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; profile: Profile | null } | { status: 'error'; message: string };

const cache = new Map<string, Profile | null>();

async function call(form: 'profile-get' | 'profile-save', data: object = {}): Promise<Profile | null> {
  if (!site.sheetsUrl) throw new Error('Profiles are not available right now, so nothing was saved. Please try again later.');
  const json = await callScript({ form, idToken: await getIdToken(), ...data });
  if (!json.ok) throw new Error(json.error || 'The profile service had a problem. Please try again.');
  return (json.profile as Profile | undefined) ?? null;
}

export async function saveProfile(uid: string, input: ProfileInput) {
  if (Object.values(input).some(looksSensitive)) throw new Error(SENSITIVE_MESSAGE);
  const saved = await call('profile-save', { ...input, consent: true });
  if (!saved) throw new Error('We could not confirm that your profile was saved. It is safe to try again.');
  cache.set(uid, saved);
}

/**
 * Loads the profile once per visit. `retry` asks again after an error. Without a uid nothing is requested: the profile
 * service needs a confirmed email address, so accounts with only a mobile number cannot use it.
 */
export function useProfile(uid: string | null): ProfileState & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ProfileState>({ status: 'loading' });
  useEffect(() => {
    if (!uid) return setState({ status: 'unavailable' });
    if (cache.has(uid)) return setState({ status: 'ready', profile: cache.get(uid) ?? null });
    let live = true;
    setState({ status: 'loading' });
    call('profile-get').then(
      (profile) => {
        cache.set(uid, profile);
        if (live) setState({ status: 'ready', profile });
      },
      (e: Error) => live && setState({ status: 'error', message: e.message }),
    );
    return () => {
      live = false;
    };
  }, [uid, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
