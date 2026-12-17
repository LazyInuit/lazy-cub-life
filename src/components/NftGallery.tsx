import { useEffect, useState } from 'react'
import { ethAddressError } from '../game/account'
import { formatCubCash } from '../game/formatCubCash'
import { SHOP_NFTS, type ShopNft } from '../game/nfts'
import { nftPrice } from '../game/nftPrices'
import { orderShopNfts } from '../game/nftShop'

type BuyResult = { ok: true } | { ok: false; reason: string }

type Props = {
  onBack: () => void
  /** Token keys already redeemed, such as "cub-16079". */
  sold: ReadonlySet<string>
  cash: number
  demo: boolean
  onBuy: (token: string, eth: string) => Promise<BuyResult>
  onSignUp: () => void
  onSold: (token: string) => void
}

type Step = 'list' | 'buy' | 'confirm' | 'done'

function offerLabel(key: string, sold: boolean) {
  if (sold) return { text: 'Sold', kind: 'sold' as const }
  const price = nftPrice(key)
  if (price == null) return { text: 'Coming soon', kind: 'soon' as const }
  return { text: formatCubCash(price), kind: 'price' as const }
}

function purchaseError(reason: string) {
  if (reason === 'broke') return 'Not enough Cub Cash.'
  if (reason === 'sold') return 'Someone just bought this NFT.'
  if (reason === 'eth') return 'Use a full ETH address, starting with 0x.'
  if (reason === 'banned') return 'This account is banned.'
  return 'The shop could not complete that purchase.'
}

/** Every NFT cub on offer. For-sale cards open checkout. Sold cards stay at the bottom and do not open. */
export function NftGallery({ onBack, sold, cash, demo, onBuy, onSignUp, onSold }: Props) {
  const [step, setStep] = useState<Step>('list')
  const [picked, setPicked] = useState<ShopNft | null>(null)
  const [eth, setEth] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listed = orderShopNfts(SHOP_NFTS, sold)
  const price = picked ? nftPrice(picked.key) : null
  const ethProblem = eth.trim() ? ethAddressError(eth) : 'Add the ETH address this NFT should be sent to.'

  useEffect(() => {
    if (step === 'list') return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leaveCheckout()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [step])

  const leaveCheckout = () => {
    setStep('list')
    setPicked(null)
    setEth('')
    setError(null)
    setBusy(false)
  }

  const openPurchase = (nft: ShopNft) => {
    setPicked(nft)
    setEth('')
    setError(null)
    setStep('buy')
  }

  const confirm = () => {
    if (!picked || price == null || busy) return
    if (demo) {
      onSignUp()
      return
    }
    if (ethProblem) {
      setError(ethProblem)
      return
    }
    setBusy(true)
    setError(null)
    void onBuy(picked.key, eth).then((result) => {
      setBusy(false)
      if (result.ok) {
        onSold(picked.key)
        setStep('done')
        return
      }
      if (result.reason === 'sold') onSold(picked.key)
      setError(purchaseError(result.reason))
    })
  }

  if (picked && price != null && step !== 'list') {
    return (
      <section className="game-screen shop-screen nft-screen nft-checkout">
        <header className="top shop-top">
          <div className="shop-nav">
            <button
              type="button"
              className="game-home nft-back"
              onClick={() => (step === 'confirm' ? setStep('buy') : leaveCheckout())}
              aria-label={step === 'confirm' ? 'Back to the purchase' : 'Back to the list'}
            >
              <span className="wood-btn">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M14.5 6 8.5 12l6 6" />
                </svg>
              </span>
            </button>
          </div>
          <h1>{step === 'done' ? 'Purchased' : step === 'confirm' ? 'Confirm' : 'Purchase'}</h1>
        </header>
        <img className="nft-hero" src={picked.src} alt={picked.name} />
        <div className="nft-checkout-card">
          <h2>{picked.name}</h2>
          <p className="nft-price nft-checkout-price">{formatCubCash(price)} Cub Cash</p>
          {step === 'buy' ? (
            <>
              <p className="nft-cash">You have {formatCubCash(cash)} Cub Cash</p>
              <button type="button" className="nft-buy nft-buy-go" disabled={cash < price} onClick={() => setStep('confirm')}>
                Purchase
              </button>
              {cash < price ? <p className="nft-error">Not enough Cub Cash.</p> : null}
            </>
          ) : null}
          {step === 'confirm' ? (
            <form
              className="nft-eth"
              onSubmit={(event) => {
                event.preventDefault()
                confirm()
              }}
            >
              <label>
                ETH wallet address
                <input
                  value={eth}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="0x…"
                  onChange={(event) => {
                    setEth(event.target.value)
                    setError(null)
                  }}
                />
              </label>
              <p className="nft-eth-note">This NFT will be sent to this address.</p>
              {error || (eth.trim() && ethProblem) ? <p className="nft-error">{error ?? ethProblem}</p> : null}
              <button type="submit" className="nft-buy nft-buy-go" disabled={busy || Boolean(ethProblem)}>
                {busy ? 'Please wait' : demo ? 'Create an account' : 'Confirm purchase'}
              </button>
            </form>
          ) : null}
          {step === 'done' ? (
            <>
              <p className="nft-eth-note">Purchased. We'll send {picked.name} to {eth.trim()}.</p>
              <button type="button" className="nft-buy" onClick={leaveCheckout}>
                Back to the list
              </button>
            </>
          ) : null}
        </div>
      </section>
    )
  }

  return (
    <section className="game-screen shop-screen nft-screen">
      <header className="top shop-top">
        <div className="shop-nav">
          <button type="button" className="game-home nft-back" onClick={onBack} aria-label="Back to the shop">
            <span className="wood-btn">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14.5 6 8.5 12l6 6" />
              </svg>
            </span>
          </button>
        </div>
        <h1>Lazy Cubs NFT's</h1>
      </header>
      <ul className="nft-grid">
        {listed.map((nft) => {
          const offer = offerLabel(nft.key, sold.has(nft.key))
          const spoken = offer.kind === 'price' ? `${offer.text} Cub Cash` : offer.text
          const body = (
            <>
              <img src={nft.src} alt="" loading="lazy" decoding="async" />
              <span className="nft-card-info">
                <strong>{nft.tag}</strong>
                <span className={offer.kind === 'sold' ? 'nft-sold' : offer.kind === 'price' ? 'nft-price' : 'nft-soon'}>
                  {offer.text}
                </span>
              </span>
            </>
          )
          if (offer.kind !== 'price') {
            return (
              <li key={nft.key}>
                <div className={offer.kind === 'sold' ? 'nft-card sold' : 'nft-card'} aria-label={`${nft.name}, ${spoken}`}>
                  {body}
                </div>
              </li>
            )
          }
          return (
            <li key={nft.key}>
              <button type="button" className="nft-card" onClick={() => openPurchase(nft)} aria-label={`${nft.name}, ${spoken}`}>
                {body}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
