/** A player's embed, from the address an editor pasted. */
export type Embed = {
  player: 'vimeo' | 'youtube'
  /**
   * The iframe's URL: the player's no-tracking one, autoplaying since the
   * visitor just asked.
   */
  src: string
}

const YOUTUBE =
  /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
const VIMEO = /^(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(?:video\/)?(\d+)/

/**
 * Returns the embed for a URL, or undefined for one of no known player.
 * YouTube through `youtube-nocookie.com`, Vimeo with `dnt=1`: neither sets
 * a cookie before playback, which cookie consent requires.
 */
export const parseEmbedUrl = (url: string): Embed | undefined => {
  const youtube = url.trim().match(YOUTUBE)
  if (youtube) {
    return {
      player: 'youtube',
      src: `https://www.youtube-nocookie.com/embed/${youtube[1]}?autoplay=1&rel=0`,
    }
  }
  const vimeo = url.trim().match(VIMEO)
  if (vimeo) {
    return {
      player: 'vimeo',
      src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1&dnt=1`,
    }
  }
  return undefined
}
