import type { ReactNode } from 'react'
import type { Route } from '../router'
import { Rail } from './Rail'
import styles from './AppFrame.module.css'

export interface AppFrameProps {
  route: Route
  updateAvailable?: boolean
  children: ReactNode
}

export function AppFrame({ route, updateAvailable = false, children }: AppFrameProps) {
  return (
    <div className={styles.shell}>
      <div className={styles.railCol}>
        <Rail route={route} updateAvailable={updateAvailable} />
      </div>
      <main className={styles.paneCol}>
        <div className={['l-cut', styles.workPane].join(' ')}>
          <div className={styles.workClip}>{children}</div>
        </div>
      </main>
    </div>
  )
}
