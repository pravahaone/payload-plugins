'use client'

// An optional Google Places search above an address's own fields
// (`googleAddressValidation`'s `search`): a choice fills the street, city,
// state, postal code, country, place id and coordinates beside it. A search
// box, not a replacement for the fields: Google's PlaceAutocompleteElement
// is a search-as-you-type widget, so the parts stay ordinary text fields a
// person can type, and the box renders nothing without a key, or when the
// script cannot load.
import { useEffect, useId, useRef, useState } from 'react'

import { useForm, useTranslation } from '@payloadcms/ui'
import type { UIFieldClientProps } from 'payload'

import { loadGoogleMapsScript } from '../../react/address/load-google-maps-script'
import type {
  FieldsTranslationKeys,
  FieldsTranslations,
} from '../../translations'
import { siblingPath } from './sibling-path'

// What this reads off a Places API (New) `Place`, and no more of
// `@types/google.maps`: the script is loaded without an npm dependency.
type AddressComponent = {
  longText?: string
  shortText?: string
  types?: string[]
}

type LatLng = { lat: () => number; lng: () => number }

type AutocompletePlace = {
  addressComponents?: AddressComponent[]
  fetchFields: (options: { fields: string[] }) => Promise<void>
  id?: string
  location?: LatLng | null
}

type PlaceAutocompleteElement = HTMLElement & {
  value: string
}

// Six decimals, the step the latitude and longitude inputs take: about ten
// centimeters, finer than any address needs.
const coordinate = (degrees: number): number => Math.round(degrees * 1e6) / 1e6

function getComponent(
  components: AddressComponent[] | undefined,
  type: string,
): AddressComponent | undefined {
  return components?.find((component) => component.types?.includes(type))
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

            const components = place.addressComponents
            const streetNumber = getComponent(
              components,
              'street_number',
            )?.longText
            const route = getComponent(components, 'route')?.longText
            const street = [streetNumber, route].filter(Boolean).join(' ')
            const city =
              getComponent(components, 'locality')?.longText ||
              getComponent(components, 'postal_town')?.longText ||
              ''
            const state =
              getComponent(components, 'administrative_area_level_1')
                ?.shortText || ''
            const zip = getComponent(components, 'postal_code')?.longText || ''
            const country = getComponent(components, 'country')?.shortText

            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'streetAddress'),
              value: street,
            })
            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'city'),
              value: city,
            })
            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'state'),
              value: state,
            })
            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'postalCode'),
              value: zip,
            })
            if (country) {
              dispatchFields({
                type: 'UPDATE',
                path: siblingPath(path, 'country'),
                value: country,
              })
            }
            if (place.id) {
              dispatchFields({
                type: 'UPDATE',
                path: siblingPath(path, 'googleMapsPlaceId'),
                value: place.id,
              })
            }
            // The row's coordinates follow the place chosen, and a place
            // without them clears the row's, so they never point at the
            // address that was there before.
            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'latitude'),
              value: place.location ? coordinate(place.location.lat()) : null,
            })
            dispatchFields({
              type: 'UPDATE',
              path: siblingPath(path, 'longitude'),
              value: place.location ? coordinate(place.location.lng()) : null,
            })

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
      // oxlint-disable-next-line react/immutability -- a cleanup flag, reported by oxlint 1.91 only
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
