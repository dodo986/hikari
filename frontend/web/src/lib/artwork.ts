/** One cover a search offered, with enough text to tell two of them apart. */
export interface CoverChoice {
  url: string
  thumb?: string
  label: string
}

/** One cover the daemon found for a game or store result. */
export interface ArtworkSearchCover {
  url?: string
  thumb?: string
  width?: number
  height?: number
}

/** One result of `artwork.search`: a game (or store hit) and the covers for it. */
export interface ArtworkCandidate {
  id?: string
  name?: string
  source?: string
  covers?: (ArtworkSearchCover | null)[]
}

/**
 * Flattens the search's games-with-covers into the cover tiles the dialog shows.
 * The daemon groups covers under the game they belong to (`candidate.covers`),
 * while `game.add_local` takes one cover URL, so each cover becomes its own
 * choice, labelled with its game and size. A cover without a usable URL is
 * dropped: a malformed answer must never render a blank tile or hand `undefined`
 * to the dialog, which is what made "Add to library" fail on `undefined.trim()`.
 */
export function coverChoices(
  candidates: (ArtworkCandidate | null | undefined)[] | null | undefined,
): CoverChoice[] {
  const out: CoverChoice[] = []
  const seen = new Set<string>()
  for (const candidate of candidates ?? []) {
    const name = typeof candidate?.name === 'string' ? candidate.name.trim() : ''
    for (const cover of candidate?.covers ?? []) {
      const url = typeof cover?.url === 'string' ? cover.url.trim() : ''
      if (url === '' || seen.has(url)) continue
      seen.add(url)
      const parts: string[] = []
      if (name !== '') parts.push(name)
      if (
        typeof cover?.width === 'number' &&
        typeof cover.height === 'number' &&
        cover.width > 0 &&
        cover.height > 0
      ) {
        parts.push(`${cover.width}×${cover.height}`)
      }
      const thumb = typeof cover?.thumb === 'string' ? cover.thumb.trim() : ''
      out.push({ url, thumb: thumb === '' ? undefined : thumb, label: parts.join(' · ') })
    }
  }
  return out
}