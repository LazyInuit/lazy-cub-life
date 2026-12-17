import { useEffect, useState } from 'react'
import milkUrl from '../assets/feed-bottle-ui.png'
import juiceUrl from '../assets/feed-carton-centered.png'
import coinUrl from '../assets/lazy-dojo/sprites/bonuses/kovu-coin.png'
import { DRINKS, type DrinkId } from '../game/drinks'
import { cubCashPillSize, formatCubCash } from '../game/formatCubCash'
import { barIsFull } from '../game/progress'
import type { CubController } from '../game/useCub'
import { isDemo, requestSignUp } from '../game/demo'
import { DemoLockBanner } from './DemoLockBanner'
import { EnergyBar } from './EnergyBar'
import { NftGallery } from './NftGallery'
import { SHOP_CUB_NFTS, SHOP_NFTS } from '../game/nfts'
import { fetchSoldNftKeys, orderShopNfts } from '../game/nftShop'
import { GamesButton, HomeButton } from './HomeButton'

type Props = {
  cub: CubController
  onBack: () => void
  onGames: () => void
}

export function ShopScreen({ cub, onBack, onGames }: Props) {
  const save = cub.save
  const [note, setNote] = useState<string | null>(null)
  const [buying, setBuying] = useState<DrinkId | null>(null)
  const [nftsOpen, setNftsOpen] = useState(false)
  const [soldNfts, setSoldNfts] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    let cancel = false
    void fetchSoldNftKeys().then((sold) => {
      if (!cancel) setSoldNfts(sold)
    })
    return () => {
      cancel = true
    }
  }, [])

  if (!save) return null
  if (nftsOpen) {
    return (
      <NftGallery
        sold={soldNfts}
        cash={save.cubCash}
        demo={isDemo()}
        onBack={() => setNftsOpen(false)}
        onSignUp={requestSignUp}
        onSold={(token) => setSoldNfts((current) => new Set(current).add(token))}
        onBuy={(token, eth) => cub.buyNft(token, eth)}
      />
    )
  }
  const full = barIsFull(save.energy)
  const demo = isDemo()

  const buy = (drink: DrinkId) => {
    if (buying) return
    setBuying(drink)
    setNote(null)
    void cub.buyDrink(drink).then((result) => {
      setBuying(null)
      if (result.ok) {
        setNote(`${DRINKS[drink].label} restored ${DRINKS[drink].restore}.`)
        return
      }
      if (result.reason === 'broke') setNote('Not enough Cub Cash.')
      else if (result.reason === 'full') setNote('Energy is already full.')
      else setNote('The shop could not pour that drink.')
    })
  }

  return (
    <section className={demo ? 'game-screen shop-screen demo-locked' : 'game-screen shop-screen'}>
      <header className="top shop-top">
        <div className="shop-nav">
          <HomeButton className="game-home" onClick={onBack} />
          <GamesButton className="game-home" onClick={onGames} />
        </div>
        <h1>Shop</h1>
        <div className="cub-cash" aria-label={`${formatCubCash(save.cubCash)} Cub Cash`}>
          <span className="cub-cash-inner">
            <img src={coinUrl} alt="" />
            <strong style={cubCashPillSize(formatCubCash(save.cubCash))}>{formatCubCash(save.cubCash)}</strong>
          </span>
        </div>
      </header>
      <EnergyBar energy={save.energy} />
      {demo ? <DemoLockBanner text="Create an account to use the shop." /> : null}
      <div className="shop-drinks">
        <DrinkCard
          image={milkUrl}
          drink="milk"
          disabled={demo || full || buying !== null || save.cubCash < DRINKS.milk.price}
          busy={buying === 'milk'}
          onBuy={() => buy('milk')}
        />
        <DrinkCard
          image={juiceUrl}
          drink="juice"
          disabled={demo || full || buying !== null || save.cubCash < DRINKS.juice.price}
          busy={buying === 'juice'}
          onBuy={() => buy('juice')}
        />
      </div>
      {SHOP_NFTS.length > 0 ? (
        <button type="button" className="shop-nft-open" onClick={() => setNftsOpen(true)}>
          <span className="shop-nft-stack" aria-hidden="true">
            {orderShopNfts(SHOP_CUB_NFTS, soldNfts).slice(0, 3).map((nft) => (
              <img key={nft.key} src={nft.src} alt="" />
            ))}
          </span>
          <span className="shop-nft-copy">
            <strong>Lazy Cubs NFT's</strong>
          </span>
        </button>
      ) : null}
      <p className="shop-note">{note ?? 'Tip: Put your cub to sleep to recover energy'}</p>
    </section>
  )
}

function DrinkCard({
  image,
  drink,
  disabled,
  busy,
  onBuy,
}: {
  image: string
  drink: DrinkId
  disabled: boolean
  busy: boolean
  onBuy: () => void
}) {
  const item = DRINKS[drink]
  return (
    <button type="button" className="shop-drink" disabled={disabled} onClick={onBuy}>
      <img src={image} alt="" />
      <span>
        <strong>{item.label}</strong>
        <em>{item.restore}</em>
      </span>
      <span className="shop-price" aria-label={`${item.price} Cub Cash`}>
        <span className="shop-price-row">
          <img src={coinUrl} alt="" />
          {busy ? '...' : item.price}
        </span>
      </span>
    </button>
  )
}
