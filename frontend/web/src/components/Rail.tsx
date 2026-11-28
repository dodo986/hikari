import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useDaemon } from '../daemon/store'
import { useT } from '../i18n/t'
import { href, type PageName, type Route } from '../router'
import { activeRailPage, PAGE_SPECS, RAIL_FOOTER_PAGES, RAIL_MAIN_PAGES, type PageSpec } from '../theme/registry'
import { BrandMark } from './BrandMark'
import { Glyph } from './lithic/Glyph'
import styles from './Rail.module.css'

export interface RailProps {
  route: Route
  updateAvailable?: boolean
}

export function Rail({ route, updateAvailable = false }: RailProps) {
  const t = useT()
  const installs = useDaemon((s) => s.installs)
  const running = useDaemon((s) => s.running)
  const modsJob = useDaemon((s) => s.mods.job)

  const active = activeRailPage(route)
  const navRef = useRef<HTMLElement>(null)
  const itemRefs = useRef<Partial<Record<PageName, HTMLAnchorElement | null>>>({})
  const [geom, setGeom] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [snap, setSnap] = useState(true)

  const activeCount = Object.keys(installs).length + Object.keys(running).length

  useLayoutEffect(() => {
    const nav = navRef.current
    const target = itemRefs.current[active]
    if (!nav || !target) {
      setGeom(null)
      return
    }

    const measure = () => {
      if (target.offsetParent === null) {
        setGeom(null)
        return
      }
      const navRect = nav.getBoundingClientRect()
      const itemRect = target.getBoundingClientRect()
      setGeom({
        left: itemRect.left - navRect.left,
        top: itemRect.top - navRect.top,
        width: itemRect.width,
        height: itemRect.height,
      })
    }

    measure()
    const frame = requestAnimationFrame(() => setSnap(false))

    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [active])

  const notchFor = (spec: PageSpec): string | null => {
    if (spec.id === 'downloads' && activeCount > 0) return 'var(--lithic-lapis)'
    if (spec.id === 'mods' && modsJob) return 'var(--lithic-lapis)'
    if (spec.id === 'settings' && updateAvailable) return 'var(--lithic-amber)'
    return null
  }

  const renderTile = (spec: PageSpec, hideOnCompact = false) => {
    const isCurrent = active === spec.id
    const notch = notchFor(spec)
    return (
      <span
        key={spec.id}
        className={['l-focus-ring', styles.destRing, hideOnCompact ? styles.hideCompact : '']
          .filter(Boolean)
          .join(' ')}
      >
        <a
          ref={(el) => {
            itemRefs.current[spec.id] = el
          }}
          href={href({ page: spec.id })}
          aria-current={isCurrent ? 'page' : undefined}
          title={t(spec.label)}
          className={['l-cut', 'l-pill-56', notch ? 'l-notch' : '', styles.dest].filter(Boolean).join(' ')}
          data-l-pulse={
            (spec.id === 'downloads' && activeCount > 0) || (spec.id === 'mods' && Boolean(modsJob))
              ? 'true'
              : undefined
          }
          style={notch ? ({ '--l-notch-color': notch } as CSSProperties) : undefined}
        >
          <Glyph name={spec.glyph} size={21} filled={isCurrent} className={styles.destIcon} />
          <span className={styles.destLabel}>{t(spec.label)}</span>
        </a>
      </span>
    )
  }

  return (
    <aside className={styles.rail} aria-label={t('Primary navigation')}>
      <span className={['l-focus-ring', styles.homeRing].join(' ')}>
        <a
          href={href({ page: 'now' })}
          className={['l-cut', styles.homeBtn].join(' ')}
          aria-label={`${t('Hikari')} — ${t(PAGE_SPECS.now.label)}`}
        >
          <BrandMark size={28} />
        </a>
      </span>

      <nav ref={navRef} className={styles.nav} data-l-snap={snap ? 'true' : undefined}>
        {geom && geom.width > 0 ? (
          <span
            className={['l-cut', 'l-pill-56', styles.selSlab].join(' ')}
            style={{
              transform: `translate(${geom.left}px, ${geom.top}px)`,
              inlineSize: `${geom.width}px`,
              blockSize: `${geom.height}px`,
            }}
            aria-hidden="true"
          />
        ) : null}

        {RAIL_MAIN_PAGES.map((spec) => renderTile(spec, spec.id === 'accounts'))}

        <div className={styles.spacer} aria-hidden="true" />
        <div className={styles.divider} aria-hidden="true" />

        {RAIL_FOOTER_PAGES.map((spec) => renderTile(spec, spec.id === 'about'))}
      </nav>
    </aside>
  )
}
