import { HELD_CRYPTO, type Wallet } from '@damp/web-shared/api';
import { accountApi } from '@damp/web-shared/api/account';
import { useAsync } from '@damp/web-shared/lib';

// The preference is read once per session and shared by every screen. A failed read is not cached, so the next screen retries.
let cached: Promise<boolean> | undefined;

/** Settings calls this after a save; tests call it with no value to drop the cache. */
export const setShowCryptoCache = (value?: boolean) => {
  cached = value === undefined ? undefined : Promise.resolve(value);
};

const load = () =>
  (cached ??= accountApi.preferences().then(
    (p) => p.showCrypto,
    () => {
      cached = undefined;
      return false;
    },
  ));

export const holdsCrypto = (wallets: Pick<Wallet, 'currency'>[] = []) => wallets.some((w) => HELD_CRYPTO.includes(w.currency));

/**
 * Whether crypto currencies are offered for the user to pick: the preference,
 * or already holding some (they have opted in by holding it). Balances they hold
 * are never hidden by this; it only trims what a picker offers.
 */
export function useShowCrypto(wallets?: Pick<Wallet, 'currency'>[]): boolean {
  const pref = useAsync(load, []);
  return !!pref.data || holdsCrypto(wallets);
}

/** The currencies a picker may offer: crypto only once the user has opted in. */
export const offerable = <T extends { code: string }>(list: T[], showCrypto: boolean) =>
  showCrypto ? list : list.filter((c) => !HELD_CRYPTO.includes(c.code));
