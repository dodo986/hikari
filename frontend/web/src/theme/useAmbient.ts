import { useEffect, useState } from 'react'
import { useTheme } from './palette'

/**
 * Lithic Ambient gate: life at rest runs only while the window is focused
 * and reduced motion is off.
 */
export function useAmbient(): boolean {
  const reduceMotion = useTheme((state) => state.reduceMotion)
  const [focused, setFocused] = useState(() =>
    typeof document === 'undefined' ? false : document.hasFocus(),
  )

  useEffect(() => {
    const onFocus = () => setFocused(true)
    const onBlur = () => setFocused(false)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return focused && !reduceMotion
}
