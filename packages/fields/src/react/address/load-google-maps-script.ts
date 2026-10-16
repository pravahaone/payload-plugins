const CALLBACK_NAME = '__loadGoogleMapsScriptCallback'

let loadPromise: Promise<void> | null = null

declare global {
  interface Window {
    google?: {
      maps: {
        importLibrary: (library: string) => Promise<unknown>
      }
    }
    [CALLBACK_NAME]?: () => void
  }
}

/**
 * Loads the Google Maps JavaScript API once per page, for Places search and
 * Address Validation, and resolves when it has loaded. Several address
 * fields can mount at once, so every caller awaits the same load. It uses
 * the script tag with a `callback` that Google documents, with no loader
 * library; `importLibrary` is on `window.google.maps` once the callback runs.
 */
export function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('loadGoogleMapsScript() is client-only'))
  }

  if (window.google?.maps?.importLibrary) {
    return Promise.resolve()
  }

  if (loadPromise) return loadPromise

  loadPromise = new Promise<void>((resolve, reject) => {
    window[CALLBACK_NAME] = () => resolve()

    const script = document.createElement('script')
    const params = new URLSearchParams({
      key: apiKey,
      libraries: 'places',
      loading: 'async',
      v: 'weekly',
      callback: CALLBACK_NAME,
    })
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`
    script.async = true
    script.onerror = () => {
      loadPromise = null
      reject(new Error('Failed to load the Google Maps JavaScript API'))
    }
    document.head.appendChild(script)
  })

  return loadPromise
}
