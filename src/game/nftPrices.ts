/**
 * Cub Cash prices for the NFT shop, loaded from "NFT shop prices.xlsx".
 * A null price stays "Coming soon". A number is the Cub Cash shown on the card.
 */
export const NFT_PRICE_LIST: { key: string; name: string; price: number | null }[] = [
  { key: 'milk-1', name: 'Milk', price: 80000 },
  { key: 'juice-1', name: 'Juice', price: 10000 },
  { key: 'juice-2', name: 'Juice', price: 10000 },
  { key: 'cub-1027', name: 'Lazy Lion Cub #1027', price: 30000 },
  { key: 'cub-1350', name: 'Lazy Lion Cub #1350', price: 25000 },
  { key: 'cub-2331', name: 'Lazy Lion Cub #2331', price: 25000 },
  { key: 'cub-2756', name: 'Lazy Lion Cub #2756', price: 25000 },
  { key: 'cub-3471', name: 'Lazy Lion Cub #3471', price: 30000 },
  { key: 'cub-3931', name: 'Lazy Lion Cub #3931', price: 25000 },
  { key: 'cub-4436', name: 'Lazy Lion Cub #4436', price: 25000 },
  { key: 'cub-12053', name: 'Lazy Lion Cub #12053', price: 5000 },
  { key: 'cub-12074', name: 'Lazy Lion Cub #12074', price: 5000 },
  { key: 'cub-12961', name: 'Lazy Lion Cub #12961', price: 5000 },
  { key: 'cub-13640', name: 'Lazy Lion Cub #13640', price: 6000 },
  { key: 'cub-13930', name: 'Lazy Lion Cub #13930', price: 5000 },
  { key: 'cub-14034', name: 'Lazy Lion Cub #14034', price: 5000 },
  { key: 'cub-14122', name: 'Lazy Lion Cub #14122', price: 5000 },
  { key: 'cub-14298', name: 'Lazy Lion Cub #14298', price: 5000 },
  { key: 'cub-14304', name: 'Lazy Lion Cub #14304', price: 6000 },
  { key: 'cub-14458', name: 'Lazy Lion Cub #14458', price: 5000 },
  { key: 'cub-14472', name: 'Lazy Lion Cub #14472', price: 5000 },
  { key: 'cub-14571', name: 'Lazy Lion Cub #14571', price: 6000 },
  { key: 'cub-16079', name: 'Lazy Lion Cub #16079', price: 6000 },
  { key: 'cub-16462', name: 'Lazy Lion Cub #16462', price: 5000 },
  { key: 'cub-16972', name: 'Lazy Lion Cub #16972', price: 5000 },
  { key: 'cub-16999', name: 'Lazy Lion Cub #16999', price: 5000 },
  { key: 'cub-17100', name: 'Lazy Lion Cub #17100', price: 6000 },
  { key: 'cub-17395', name: 'Lazy Lion Cub #17395', price: 5000 },
  { key: 'cub-17437', name: 'Lazy Lion Cub #17437', price: 5000 },
  { key: 'cub-19302', name: 'Lazy Lion Cub #19302', price: 5000 },
  { key: 'cub-19894', name: 'Lazy Lion Cub #19894', price: 7000 },
  { key: 'cub-20202', name: 'Lazy Lion Cub #20202', price: 6000 },
  { key: 'cub-20985', name: 'Lazy Lion Cub #20985', price: 5000 },
  { key: 'cub-22300', name: 'Lazy Lion Cub #22300', price: 5000 },
  { key: 'cub-22630', name: 'Lazy Lion Cub #22630', price: 5000 },
  { key: 'cub-22974', name: 'Lazy Lion Cub #22974', price: 6000 },
  { key: 'cub-23927', name: 'Lazy Lion Cub #23927', price: 6000 },
  { key: 'cub-27100', name: 'Lazy Lion Cub #27100', price: 6000 },
  { key: 'cub-29573', name: 'Lazy Lion Cub #29573', price: 5000 },
  { key: 'cub-29983', name: 'Lazy Lion Cub #29983', price: 6000 },
  { key: 'cub-30747', name: 'Lazy Lion Cub #30747', price: 5000 },
]

const NFT_PRICE_BY_KEY = new Map(NFT_PRICE_LIST.map((row) => [row.key, row.price]))

/** Cub Cash for a shop NFT, or null when it is not priced yet. */
export function nftPrice(key: string): number | null {
  const price = NFT_PRICE_BY_KEY.get(key)
  return price == null ? null : price
}
