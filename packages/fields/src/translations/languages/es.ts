import type { PluginDefaultTranslationsObject, PluginLanguage } from '../types'

/** The admin panel's strings in Spanish, key for key with `en.ts`. */
export const esTranslations: PluginDefaultTranslationsObject = {
  'payload-fields': {
    additionalName: 'Segundo nombre',
    addressAppleMapsAuid: 'Apple Maps AUID',
    addressApplied: 'Se aplicó la dirección sugerida por Google.',
    addressApply: 'Aplicar la dirección sugerida',
    addressChecking: 'Comprobando…',
    addressCity: 'Ciudad',
    addressConfirmed: 'Confirmada.',
    addressConfirmedTag: '✓ Confirmada',
    addressCouldNotCheck:
      'No se pudo comprobar en este momento (Address Validation no está configurado o no está disponible).',
    addressCountry: 'País',
    addressExtended: 'Apartamento / oficina / unidad',
    addressExtendedPlaceholder: 'Apto. 4B',
    addressGoogleMapsPlaceId: 'Google Maps Place ID',
    addressLastChecked: ', última comprobación: {{when}}',
    addressLoadingMaps: 'Cargando Google Maps…',
    addressNeedsReviewTag: '⚠ Requiere revisión',
    addressPartsUnconfirmed:
      'No se pudieron confirmar algunas partes de esta dirección.',
    addressPostalCode: 'Código postal',
    addressRow: 'Dirección {{number}}',
    addressRowWith: 'Dirección {{number}}: {{detail}}',
    addressSearchHint:
      'Opcional. Al elegir una sugerencia se rellenan los campos de abajo. También puede escribir la dirección a mano.',
    addressSearchLabel: 'Buscar una dirección',
    addressState: 'Estado / provincia',
    addressStreet: 'Dirección',
    addressStreetPlaceholder: 'Calle Mayor 1234',
    addressSuggests: 'Google sugiere: {{address}}',
    addressUnconfirmed: 'Sin confirmar: {{parts}}.',
    addressValidate: 'Validar la dirección',
    addressValidationHint:
      'Opcional. Comprueba los campos de arriba con Google Address Validation. Nunca impide guardar, sea cual sea el resultado.',
    addressValidationLabel: 'Validación de la dirección',
    dataURLChoose: 'Elegir un archivo',
    dataURLInvalid: 'No se pudo leer el archivo como imagen.',
    dataURLPreview: 'Vista previa',
    dataURLTooLarge: 'El archivo supera los {{size}} KB.',
    dataURLTypeRefused: 'Elija un archivo de uno de estos tipos: {{types}}.',
    dayFriday: 'Viernes',
    dayMonday: 'Lunes',
    daySaturday: 'Sábado',
    daySunday: 'Domingo',
    dayThursday: 'Jueves',
    dayTuesday: 'Martes',
    dayWednesday: 'Miércoles',
    familyName: 'Apellidos',
    givenName: 'Nombre',
    honorificPrefix: 'Tratamiento',
    honorificSuffix: 'Sufijo',
    hours: 'Horario',
    hoursCloses: 'Cierra',
    hoursDays: 'Días',
    hoursNote: 'Nota',
    hoursOpens: 'Abre',
    hoursRowDescription:
      'Una fila indica los días que cubre y el horario; una nota dice para qué es la fila.',
    hoursTime:
      'Una hora se escribe como HH:MM, en formato de 24 horas: 09:30, 17:00.',
    phoneCountry: 'País',
    phoneCountryDescription:
      'Se toma del número al guardar; un número de otro país se escribe con + y su prefijo.',
    phoneExt: 'Ext.',
    phoneNumber: 'Número de teléfono',
    phoneRow: 'Teléfono {{number}}',
    phoneRowWith: 'Teléfono {{number}}: {{detail}}',
    suffixJr: 'hijo',
    suffixPhd: 'PhD',
    suffixSr: 'padre',
    titleDr: 'Dr./Dra.',
    titleMr: 'Sr.',
    titleMrs: 'Sra.',
    titleMs: 'Sra./Srta.',
    titleProf: 'Prof.',
    titleRev: 'Rvdo./Rvda.',
  },
}

/** Spanish as one of Payload's languages, for the map in `../index.ts`. */
export const es: PluginLanguage = {
  dateFNSKey: 'es',
  translations: esTranslations,
}
