import { useEffect, useState } from 'react'
import { adminNftComplete, adminNftPurchases, type NftPurchase } from '../game/admin'
import { NFT_PRICE_LIST } from '../game/nftPrices'

function nftName(token: string) {
  return NFT_PRICE_LIST.find((row) => row.key === token)?.name ?? token
}

function when(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Purchases from the NFT shop, so the NFT can be sent to the address the player gave. */
export function AdminNftPurchases({ refreshKey }: { refreshKey: number }) {
  const [rows, setRows] = useState<NftPurchase[] | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let cancel = false
    setError(null)
    void adminNftPurchases()
      .then((next) => {
        if (!cancel) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof Error ? reason.message : 'Could not load NFT purchases.')
      })
    return () => {
      cancel = true
    }
  }, [refreshKey])

  const complete = async (token: string) => {
    setBusy(token)
    setError(null)
    try {
      await adminNftComplete(token)
      setRows((current) => current?.map((row) => (row.token === token ? { ...row, completed: true } : row)) ?? current)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not mark that purchase completed.')
    } finally {
      setBusy(null)
    }
  }

  const copy = async (eth: string) => {
    try {
      await navigator.clipboard.writeText(eth)
      setCopied(eth)
    } catch {
      setCopied(null)
    }
  }

  if (rows === undefined && error) {
    return (
      <section className="admin-card admin-wide">
        <h2>NFT shop purchases</h2>
        <p className="admin-error">{error}</p>
      </section>
    )
  }
  if (rows === undefined) return null
  if (rows === null) {
    return (
      <section className="admin-card admin-wide">
        <h2>NFT shop purchases</h2>
        <p>
          Purchases need one database update. In the Supabase SQL editor, paste <code>supabase/nft-shop.sql</code> and run it.
        </p>
      </section>
    )
  }

  return (
    <section className="admin-card admin-wide">
      <div className="admin-section-head">
        <h2>NFT shop purchases</h2>
        <span className="admin-muted">
          {rows.filter((row) => !row.completed).length} to send · {rows.filter((row) => row.completed).length} completed
        </span>
      </div>
      {error ? <p className="admin-error">{error}</p> : null}
      {rows.length === 0 ? <p>No NFT has been purchased yet.</p> : null}
      {rows.length > 0 ? (
        <div className="admin-table" role="table" aria-label="NFT shop purchases">
          <div className="admin-row admin-row-head admin-nft-row" role="row">
            <span role="columnheader">When</span>
            <span role="columnheader">Player</span>
            <span role="columnheader">NFT</span>
            <span role="columnheader">Cub Cash</span>
            <span role="columnheader">ETH address</span>
            <span role="columnheader">Delivery</span>
          </div>
          {rows.map((row) => (
            <div key={`${row.token}-${row.at}`} className="admin-row admin-nft-row" role="row">
              <span role="cell">{when(row.at)}</span>
              <span role="cell">{row.username}</span>
              <span role="cell">{nftName(row.token)}</span>
              <span role="cell">{row.price.toLocaleString('en-US')}</span>
              <span role="cell" className="admin-nft-eth">
                {row.eth ? (
                  <button type="button" onClick={() => void copy(row.eth)}>
                    {copied === row.eth ? 'Copied' : row.eth}
                  </button>
                ) : (
                  '—'
                )}
              </span>
              <span role="cell">
                {row.completed ? (
                  <span className="admin-chip admin-chip-ok">Completed</span>
                ) : (
                  <button
                    type="button"
                    className="admin-small-btn"
                    disabled={busy === row.token}
                    onClick={() => void complete(row.token)}
                  >
                    {busy === row.token ? 'Saving' : 'Mark completed'}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}
