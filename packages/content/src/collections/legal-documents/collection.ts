import {
  BlocksFeature,
  HeadingFeature,
  lexicalEditor,
  OrderedListFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type {
  CollectionConfig,
  Field,
  OptionObject,
  SelectFieldSingleValidation,
  TextFieldSingleValidation,
} from 'payload'

import { DAY } from '@pravahaone/payload-fields/day'
import { metaGroup } from '@pravahaone/payload-fields/seo'
import { revalidateAddressed } from '@pravahaone/shared/payload'

import {
  canUpdateLegalDocuments,
  canManageLegalDocuments,
  hasAnyPermission,
  canReadLegalDocuments,
  createPublishingAccess,
} from '../../access'
import { FEATURE_OPTIONS } from '../../legal/features'
import { setLegalValues, policyCheckEndpoint } from '../../legal/policy-check'
import { validateLegalBody } from '../../legal/validate-legal-body'
import { getContentOptions } from '../../options'
import type { ContentSlugMap } from '../../slugs'
import { everyLanguage, tr } from '../../translations/labels'
import { legalFeatureBlock } from './legal-feature'
import { legalPlaceholderBlock } from './legal-placeholder'
import { legalValueBlock } from './legal-value'

/**
 * Revalidates a published legal document's page in every language, and the
 * footer's link list by its tag.
 */
const revalidateLegalDocument = revalidateAddressed<{
  id: number | string
  slug?: null | string
}>({
  pathOf: (doc) => (doc.slug ? `/legal/${doc.slug}` : undefined),
  revalidate: (req) => getContentOptions(req.payload).revalidate,
  tags: ['legal-documents'],
})

/**
 * The legal document types. The reserved ones are found by type
 * (`getTermsVersion` reads `terms`); `other` takes any other document.
 */
export const LEGAL_DOCUMENT_TYPES = [
  { label: tr('content:legal.kindTerms'), value: 'terms' },
  { label: tr('content:legal.kindPrivacy'), value: 'privacy' },
  { label: tr('content:legal.kindCookies'), value: 'cookies' },
  { label: tr('content:legal.kindOther'), value: 'other' },
] as const

/**
 * Validates one document per reserved type, which code finds by type;
 * `other` repeats, so the field is not `unique`.
 */
const validateReservedType: SelectFieldSingleValidation = async (
  value,
  { collectionSlug, id, req },
) => {
  if (typeof value !== 'string' || value === 'other') return true
  if (!req?.payload || !collectionSlug) return true

  const existing = await req.payload.find({
    collection: collectionSlug as 'legal-documents',
    where: { type: { equals: value } },
    limit: 2,
    pagination: false,
    depth: 0,
    // Sees every document, so one hidden from the editor still clashes.
    overrideAccess: true,
    // In the save's transaction, so it sees what that transaction wrote.
    req,
  })

  const clash = existing.docs.some((doc) => doc.id !== id)

  return clash
    ? req.t('content:legal.typeTaken' as never, { value } as never)
    : true
}

/**
 * Validates that a slug is one path segment, since every link builds
 * `/${locale}/legal/${slug}`; a bad one is refused at save, never cleaned
 * on read.
 */
const validateSlugSegment: TextFieldSingleValidation = (value, { req }) => {
  if (!value) return req.t('content:legal.slugRequired' as never)

  if (value !== value.trim()) {
    return req.t('content:legal.slugSpaced' as never)
  }

  if (value.includes('/')) {
    return req.t('content:legal.slugOneSegment' as never)
  }

  if (!/^[a-z0-9-]+$/.test(value)) {
    return req.t('content:legal.slugCharacters' as never)
  }

  return true
}

/** The check against the configuration, in the document's sidebar. */
const policyCheckField: Field = {
  name: 'policyCheck',
  type: 'ui',
  admin: {
    components: {
      Field: '@pravahaone/payload-content/client#LegalPolicyCheck',
    },
    position: 'sidebar',
  },
}

/**
 * Builds the legal documents collection: terms of use, privacy and cookie
 * policies and any other legal text, in one collection rather than three
 * globals. Legal text is never machine-translated, so there is no
 * translate hook.
 *
 * A value the text states inline (`legalValue`) is one a setting decides,
 * filled at each save, or one of the app's own; a placeholder
 * (`legalPlaceholder`) marks a starting text. Either still unfinished keeps
 * a document from being published. With `policy` (the app passed
 * `legal.policy`), the text is also checked: the feature tags
 * (`legalFeature`), the values filled at each save, and the check in the
 * sidebar, which `disabled` hides and leaves without its endpoint.
 */
export const createLegalDocumentsCollection = (
  slugs: ContentSlugMap,
  {
    disabled = false,
    policy = false,
  }: { disabled?: boolean; policy?: boolean } = {},
): CollectionConfig => {
  const featureOptions: OptionObject[] = []
  const { create, delete: remove } = createPublishingAccess(
    canManageLegalDocuments,
  )
  return {
    slug: slugs.legalDocuments,
    access: {
      // `updateLegalDocuments` changes the text; `manageLegalDocuments`
      // decides which documents exist. Publishing one, and changing or
      // removing a published one, is `publishContent`'s.
      create,
      delete: remove,
      read: canReadLegalDocuments,
      // Old published versions keep text since replaced.
      readVersions: ({ req }) =>
        hasAnyPermission(req, 'updateLegalDocuments', 'manageLegalDocuments'),
      update: createPublishingAccess(canUpdateLegalDocuments).update,
    },
    admin: {
      defaultColumns: ['title', 'type', 'version', 'effectiveDate'],
      description: tr('content:legal.collectionDescription'),
      group: everyLanguage((s) => s.content['legal.group']),
      useAsTitle: 'title',
    },
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
        localized: true,
      },
      {
        name: 'type',
        type: 'select',
        options: [...LEGAL_DOCUMENT_TYPES],
        required: true,
        index: true,
        validate: validateReservedType,
        admin: {
          description: tr('content:legal.kindDescription'),
        },
      },
      {
        name: 'slug',
        type: 'text',
        required: true,
        unique: true,
        index: true,
        // Shared across locales and typed by hand, never derived from the
        // title: app store listings and print quote these URLs.
        validate: validateSlugSegment,
        admin: {
          // Its example holds no slash, so nobody pastes a path.
          description: tr('content:legal.slugDescription'),
          position: 'sidebar',
        },
      },
      {
        name: 'version',
        type: 'text',
        required: true,
        defaultValue: '1.0',
        admin: {
          description: tr('content:legal.versionDescription'),
          position: 'sidebar',
        },
      },
      {
        name: 'effectiveDate',
        type: 'date',
        required: true,
        admin: {
          ...DAY,
          description: tr('content:legal.effectiveDescription'),
          position: 'sidebar',
        },
      },
      ...(policy
        ? [
            disabled
              ? {
                  ...policyCheckField,
                  admin: { ...policyCheckField.admin, disabled: true },
                }
              : policyCheckField,
          ]
        : []),
      {
        name: 'body',
        type: 'richText',
        required: true,
        localized: true,
        validate: validateLegalBody,
        // Lists, the values the text states inline, the feature tags, and
        // the placeholder a starting text opens with.
        editor: lexicalEditor({
          features: ({ rootFeatures }) => [
            ...rootFeatures,
            HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
            OrderedListFeature(),
            UnorderedListFeature(),
            BlocksFeature({
              blocks: [legalPlaceholderBlock],
              inlineBlocks: [
                legalValueBlock,
                ...(policy ? [legalFeatureBlock(featureOptions)] : []),
              ],
            }),
          ],
        }),
      },
      // No OG image column: a policy page is shared with the site's image.
      metaGroup({ image: false }),
    ],
    ...(policy ? { custom: { [FEATURE_OPTIONS]: featureOptions } } : {}),
    ...(policy && !disabled ? { endpoints: [policyCheckEndpoint] } : {}),
    hooks: {
      // Cache only: legal text is never machine-translated.
      afterChange: [revalidateLegalDocument.afterChange],
      afterDelete: [revalidateLegalDocument.afterDelete],
      beforeChange: [
        ...(policy ? [setLegalValues] : []),
        revalidateLegalDocument.beforeChange,
      ],
    },
    versions: {
      // An accepted version's text stays answerable after it is superseded:
      // every version is kept (`maxPerDoc: 0`), not Payload's last 100.
      drafts: true,
      maxPerDoc: 0,
    },
  }
}
