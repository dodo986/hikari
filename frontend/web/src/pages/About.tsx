import { useDaemon } from '../daemon/store'
import { openUrl } from '../host/bridge'
import { useT } from '../i18n/t'
import { PAGE_SPECS } from '../theme/registry'
import { BrandMark } from '../components/BrandMark'
import { Claim } from '../components/lithic/Claim'
import { Code39 } from '../components/lithic/Code39'
import { Facts } from '../components/lithic/Facts'
import { Plaque } from '../components/lithic/Plaque'
import { Section } from '../components/lithic/Section'
import { Slab } from '../components/lithic/Slab'
import { SheetPage } from '../components/sheet/SheetPage'

const GITHUB = 'https://github.com/dodo986'

export function About() {
  const t = useT()
  const status = useDaemon((state) => state.status)
  const version = status?.version ?? 'dev'

  const references = [
    t('Lithic: geometric chamfered surfaces, mineral colour semantics and printed engineering sheet layout.'),
    t('Heroic Games Launcher: store behaviour, launch pipeline and settings semantics.'),
    t('OptiScaler: upscaling and frame generation integration, implemented clean-room.'),
  ]

  return (
    <SheetPage
      spec={PAGE_SPECS.about}
      badge={
        <Claim tone="idle" mono>
          GPL-3.0-or-later
        </Claim>
      }
    >
      <Slab>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--lithic-space-s4)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lithic-space-s4)' }}>
            <BrandMark size={44} />
            <div style={{ display: 'grid', gap: '4px' }}>
              <h1 className="l-type-sentence" style={{ margin: 0 }}>
                {`Hikari ${version}`}
              </h1>
              <p className="l-type-body" style={{ margin: 0, color: 'var(--lithic-fg2)' }}>
                {t('A Linux storefront launcher for Epic, GOG, Amazon, Steam and local titles.')}
              </p>
            </div>
          </div>
          <Code39 value={`HIKARI ${version}`} height={24} />
        </div>

        <Facts
          items={[
            { label: t('Author'), value: 'dodo986' },
            { label: t('License'), value: 'GPL-3.0-or-later', mono: true },
            { label: t('Design language'), value: 'Lithic (Ryoku beta)' },
            { label: t('Typography'), value: 'Geologica · Martian Mono · Material Symbols Sharp' },
          ]}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lithic-space-s2)' }}>
          <Plaque kind="line" icon="open_in_new" onClick={() => void openUrl(GITHUB)}>
            {`${t('GitHub')} · @dodo986`}
          </Plaque>
        </div>
      </Slab>

      <Section
        index="01"
        kicker={t('Credits')}
        title={t('References')}
        summary={t('Systems, semantics and craft that Hikari builds upon.')}
      >
        <Slab>
          <ul
            style={{
              margin: 0,
              paddingInlineStart: '20px',
              display: 'grid',
              gap: 'var(--lithic-space-s2)',
              color: 'var(--lithic-fg2)',
            }}
          >
            {references.map((line) => (
              <li key={line} className="l-type-body">
                {line}
              </li>
            ))}
          </ul>
        </Slab>
      </Section>
    </SheetPage>
  )
}
