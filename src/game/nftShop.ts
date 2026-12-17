import { supabase } from './supabase'

/** Available offers stay in their current order. Redeemed ones follow, in that same order. */
export function orderShopNfts<T extends { key: string }>(items: readonly T[], sold: ReadonlySet<string>): T[] {
  const available: T[] = []
  const taken: T[] = []
  for (const item of items) {
    if (sold.has(item.key)) taken.push(item)
    else available.push(item)
  }
  return [...available, ...taken]
}

/** Token keys already redeemed for Cub Cash, such as "cub-16079" or "milk-1". */
export async function fetchSoldNftKeys(): Promise<Set<string>> {
  if (!supabase) return new Set()
  const { data, error } = await supabase.rpc('nft_shop_sold')
  if (error || !Array.isArray(data)) return new Set()
  return new Set(data.filter((key): key is string => typeof key === 'string'))
}
