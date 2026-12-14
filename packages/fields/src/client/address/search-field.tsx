'use client'

// An optional Google Places search above an address's own fields
// (`googleAddressValidation`'s `search`): a choice fills the street, the
// neighborhood or district, city, state, postal code, country, place id and
// coordinates beside it, and clears the other maps' ids. A search box, not a replacement for the fields:
// Google's PlaceAutocompleteElement is a search-as-you-type widget, so the
// parts stay ordinary text fields a person can type, and the box renders
// nothing without a key, or when the script cannot load.
import { useEffect, useId, useRef, useState } from 'react'

import { useForm, useTranslation } from '@payloadcms/ui'
import type { UIFieldClientProps } from 'payload'

import { loadGoogleMapsScript } from '../../react/address/load-google-maps-script'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'
import { placeRowValues, type ChosenPlace } from './place-address'
import { siblingPath } from './sibling-path'

type AutocompletePlace = ChosenPlace & {
  fetchFields: (options: { fields: string[] }) => Promise<void>
}

type PlaceAutocompleteElement = HTMLElement & {
  value: string
}

/** The search above an address's fields, with the browser key the site gave its adapter. */
export function AddressSearchField({
  apiKey,
  path,
}: UIFieldClientProps & { apiKey?: string }) {
  const { t } = useTranslation<FieldsTranslations, FieldsTranslationKeys>()
  const { dispatchFields } = useForm()
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>(
    apiKey ? 'loading' : 'unavailable',
  )
  const inputId = useId()

  useEffect(() => {
    if (!apiKey) return
    let cancelled = false

    loadGoogleMapsScript(apiKey)
      .then(() => window.google!.maps.importLibrary('places'))
      .then((library) => {
        if (cancelled || !containerRef.current) return

        const { PlaceAutocompleteElement: PlaceAutocompleteElementCtor } =
          library as {
            PlaceAutocompleteElement: new () => PlaceAutocompleteElement
          }
        const autocomplete = new PlaceAutocompleteElementCtor()

        autocomplete.addEventListener('gmp-select', (event) => {
          void (async () => {
            const { placePrediction } = event as unknown as {
              placePrediction: { toPlace: () => AutocompletePlace }
            }
            const place = placePrediction.toPlace()
            // `location` is billed in the same tier as the address
            // components (Place Details Essentials), so the coordinates
            // cost nothing more than the address does.
            await place.fetchFields({
              fields: ['addressComponents', 'id', 'location'],
            })

            for (const [name, value] of Object.entries(
              await placeRowValues(place),
            )) {
              dispatchFields({
                type: 'UPDATE',
                path: siblingPath(path, name),
                value,
              })
            }

            // The search text is not stored: clear it after a selection,
            // so it is ready for the next search rather than showing old
            // text that looks like the stored address.
            autocomplete.value = ''
          })()
        })

        containerRef.current.replaceChildren(autocomplete)
        if (!cancelled) setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable')
      })

    return () => {
      cancelled = true
    }
  }, [apiKey, path, dispatchFields])

  // No API key, or the script failed to load: render nothing rather than
  // an error. The address fields below still work.
  if (status === 'unavailable') return null

  return (
    <div style={{ marginBottom: '1rem' }}>
      <label
        htmlFor={inputId}
        style={{
          color: 'var(--color-text)',
          display: 'block',
          fontSize: '0.85rem',
          fontWeight: 600,
          marginBottom: '0.3rem',
        }}
      >
        {t('payload-fields:addressSearchLabel')}
      </label>
      <div id={inputId} ref={containerRef} />
      {status === 'loading' && (
        <p
          style={{
            color: 'var(--color-text-secondary)',
            fontSize: '0.8rem',
            marginTop: '0.3rem',
          }}
        >
          {t('payload-fields:addressLoadingMaps')}
        </p>
      )}
      <p
        style={{
          color: 'var(--color-text-secondary)',
          fontSize: '0.8rem',
          marginTop: '0.3rem',
        }}
      >
        {t('payload-fields:addressSearchHint')}
      </p>
    </div>
  )
}
