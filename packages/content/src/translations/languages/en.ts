import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `content`
 * namespace: the labels, descriptions and select options of the pages,
 * posts, tags, legal documents, editorial records, header and footer,
 * blocks, link fields and search index. A language the app enables without
 * a file of its own takes these, and the app's own value for a key wins.
 */
export const enTranslations = {
  content: {
    address: 'Address',
    addressDescription:
      'Where it is, as far as it is known: a street, a town, or both.',
    biographies: 'Biographies',
    biography: 'Biography',
    biographyDescription:
      'A short public record of a person the site talks about: a speaker, an author, the source of a quote. Not an account: nothing here signs in, and nothing here comes from one.',
    biographyText: 'Biography',
    biographyTextDescription:
      'A few sentences, as a card or a byline shows them.',
    born: 'Born',
    coordinates: 'Coordinates',
    coordinatesDescription:
      'For a pin on a map. Decimal degrees; north and east are positive.',
    description: 'Description',
    descriptionDescription: 'A few sentences, as a card shows them.',
    'dates.circa': 'Approximately (c.)',
    'dates.date': 'Date',
    'dates.end': 'Until',
    'dates.endBeforeStart': 'The end is before the start.',
    'dates.endDescription':
      'For a span: when it ended, known to the same precision.',
    'dates.precision': 'Known to the',
    'dates.precisionDescription':
      'How much of the date is known. A month or a year is kept as its first day; a date nobody knows is left empty.',
    'dates.precisions.day': 'Day',
    'dates.precisions.month': 'Month',
    'dates.precisions.year': 'Year',
    died: 'Died',
    earlierName: 'Earlier name',
    earlierNameDescription:
      'The name they were known by before, such as a name at birth. Optional.',
    editorsNote: 'Note for editors',
    editorsNoteDescription:
      'For whoever works on this document. Only they see it, and only here: it is never on the site.',
    facilities: 'Facilities',
    facility: 'Facility',
    facilityDescription:
      'Something on the organization’s own ground (a hall, a building, a course, a ride) that other documents name. Not a location: no address of its own, nothing is booked at it, and it is not in the footer.',
    hoursDescription:
      'When it is open, where that differs from the location it is in.',
    coordinatesBoth: 'Give both coordinates or neither.',
    kind: 'Kind',
    kindDescription: 'Which kind, for the icon it is shown with.',
    nameInScript: 'Name in its own script',
    nameInScriptDescription:
      'The name as its own language writes it, shown with that language marked so the right face and voice are used. Optional.',
    nameLanguage: 'Its language',
    languageRequired: 'Say which language it is written in.',
    'outline.empty': 'A Heading {{level}} has no text.',
    'outline.heading': 'Headings to look at',
    'outline.level':
      '“{{text}}” is a Heading {{level}}. A text uses Heading 2 to Heading 4.',
    'outline.skipped':
      '“{{text}}” is a Heading {{level}} with no Heading {{missing}} before it.',
    people: 'People',
    peopleDescription: 'Whose lives it is part of.',
    picture: 'Picture',
    place: 'Place',
    placeDescription:
      'Somewhere the site mentions and nothing here depends on: a building, a town, a city, a campus elsewhere. Not a location: nothing is booked, held or collected there.',
    places: 'Places',
    portrait: 'Portrait',
    role: 'Role',
    roleDescription: 'One line: a role, an office, an affiliation.',
    summary: 'Summary',
    summaryDescription: 'A sentence or two, as a timeline shows it.',
    tenure: 'Tenure',
    tenureDescription:
      'Dates or a span as a card shows them under the portrait: “1921–1987”, “Chair 1998–2011”.',
    quote: 'Quote',
    quoteChecked: 'Checked',
    quoteCheckedAgainst: 'Against',
    quoteCheckedBy: 'By',
    quoteCheckedDescription:
      'Who checked the words against their source, which edition, and when. A quote is published only once this says what it was checked against.',
    quoteCheckedOn: 'On',
    quoteCite: 'Online at',
    quoteDescription:
      'A saying, checked against its source, that pages and posts quote: the words in each of the site’s languages, the original where it was first said in another, who said it and where it is from.',
    quoteOriginal: 'The original',
    quoteOriginalDescription:
      'The words as first said or written, in their own script, where that is not the site’s language. Shown beneath the translation, marked with its language.',
    quoteOriginalLanguage: 'Its language',
    quoteReference: 'Reference',
    quoteReferenceDescription: 'Volume, section, page or date.',
    quoteSpeaker: 'Who said it',
    quoteText: 'The words',
    quoteTextDescription:
      'In the reader’s language: the translation, in each of the site’s languages, or the words themselves where they were said in it.',
    quoteTranslator: 'Whose translation',
    quoteTranslatorDescription:
      '“Our translation”, or the published one, credited.',
    quoteTransliteration: 'Transliteration',
    quoteTransliterationDescription:
      'The original in Latin letters, for reading aloud. Optional.',
    quoteUnchecked:
      'Check the words against their source, and say what against, before publishing.',
    quoteWork: 'Work',
    quotes: 'Quotes',
    timelineEntries: 'Timeline entries',
    timelineEntry: 'Timeline entry',
    timelineEntryDescription:
      'A dated moment the site tells (a founding, an opening, an anniversary) with whose lives it is part of, where, and which location. A timeline on a page is a listing of these.',
    title: 'Title',
    when: 'When',
    whenDescription:
      'As far as it is known: a day, a month or a year, approximately if need be, and an end for a span.',
    linkNone: 'Nowhere',
    linkPage: 'A page',
    linkUrl: 'A page elsewhere',
    whereToSend: 'Where to send the reader',
    whereToSendDescription:
      'The page that tells the story in full, a page elsewhere, or nowhere. Held once here, so every mention links the same way.',
    'albums.access': 'Who may see it',
    'albums.accessDescription':
      'Everyone, anyone signed in, or one group. Each photo has its own setting too, and a reader must pass both.',
    'albums.collectionDescription':
      'Sets of photos, each seen by the people its setting names once it is published. Its photos are added in the album photos, each reviewed before anyone outside the panel sees it.',
    'albums.consent.altMissing':
      '{{count}} approved photo(s) have no alt text in the site’s default language yet. Write it before publishing.',
    'albums.consent.at': 'When',
    'albums.consent.by': 'By',
    'albums.consent.description':
      'Asked at every publish, and kept with who confirmed it and when.',
    'albums.consent.required': 'Confirm this before publishing the album.',
    'albums.consent.stored': 'Last confirmed',
    'albums.consent.storedDescription':
      'Who confirmed the sentence above when the album was last published, when, and the sentence as it read.',
    'albums.consent.storedWording': 'What was confirmed',
    'albums.consent.wording':
      'Everyone who can be recognized in this album’s photos agreed to be shown, and no child who can be recognized is shown without a parent’s or guardian’s agreement.',
    'albums.cover': 'Cover',
    'albums.coverDescription':
      'One of the album’s own photos. A public album needs one that is approved and public.',
    'albums.coverNotPublic':
      'A public album’s cover is one of its own photos that is approved and public.',
    'albums.coverRequired':
      'A public album needs a cover: an approved, public photo.',
    'albums.date': 'Date',
    'albums.dateDescription':
      'When the photos were taken, for ordering the albums.',
    'albums.description': 'Description',
    'albums.descriptionDescription': 'A few sentences about the album.',
    'albums.group': 'Photos',
    'albums.photos.access': 'Who may see it',
    'albums.photos.accessDescription':
      'Anyone signed in, unless you choose otherwise. A reader must also pass the album’s setting, so a photo can be narrower than its album, never wider.',
    'albums.photos.album': 'Album',
    'albums.photos.caption': 'Caption',
    'albums.photos.captionDescription': 'Shown with the photo.',
    'albums.photos.collectionDescription':
      'The photos in the albums, one file each. Nothing here is shown outside the panel until it is approved and its album is published.',
    'albums.photos.people': 'Who is in it',
    'albums.photos.peopleBeforeApproval':
      'Say who can be recognized in the photo before approving it.',
    'albums.photos.peopleDescription': 'Who can be recognized in the photo.',
    'albums.photos.peopleOptions.adults': 'Adults only',
    'albums.photos.peopleOptions.minors': 'A child among them',
    'albums.photos.peopleOptions.none': 'Nobody',
    'albums.photos.plural': 'Album photos',
    'albums.photos.consentDescription':
      'Asked when a photo of a published album is approved or shown to more people, and kept with its review.',
    'albums.photos.consentRequired':
      'Confirm this before showing the photo in its published album.',
    'albums.photos.review': 'Review',
    'albums.photos.reviewConsentWording': 'What was confirmed',
    'albums.photos.reviewAt': 'Reviewed at',
    'albums.photos.reviewBy': 'Reviewed by',
    'albums.photos.reviewNote': 'Note',
    'albums.photos.reviewStatus': 'Status',
    'albums.photos.reviewStatuses.approved': 'Approved',
    'albums.photos.reviewStatuses.pending': 'Waiting for review',
    'albums.photos.reviewStatuses.withheld': 'Withheld',
    'albums.photos.singular': 'Album photo',
    'albums.photos.tagsDescription':
      'What this photo is about, where it differs from its album.',
    'albums.photos.uploadedBy': 'Added by',
    'albums.photosDescription':
      'The album’s photos, in the order they are shown. Drag to reorder.',
    'albums.plural': 'Albums',
    'albums.singular': 'Album',
    'albums.title': 'Title',
    'albums.wallUnknown': 'No group called “{{value}}” is offered.',
    'albums.access.member': 'Anyone signed in',
    'albums.access.public': 'Everyone',
    'kinds.building': 'Building',
    'kinds.campus': 'Campus',
    'kinds.city': 'City',
    'kinds.hall': 'Hall',
    'kinds.room': 'Room',
    'kinds.shop': 'Shop',
    'kinds.town': 'Town',
    createInDefaultLocale:
      'Create this document in {{language}} first, then add other languages.',
    postKind: 'Kind',
    postKindDescription:
      'What sort of writing this is. It sets where the post is listed and the address it answers at.',
    'postKinds.announcement': 'Announcement',
    'postKinds.announcementDescription':
      'News of the organization, listed under /announcements.',
    'postKinds.article': 'Article',
    'postKinds.articleDescription':
      'A piece of writing, listed under /articles.',
    'postKinds.report': 'Report',
    'postKinds.reportDescription':
      'What happened at an event, listed under /reports and on the event’s page.',
    postKindUnknown: 'No kind called “{{kind}}” is offered.',
    postPath: 'Address',
    postPathDescription:
      'The post’s address on the site, from its kind and its slug. Changing either changes it, and the old address redirects.',
    'blocks.bannerInfo': 'Info',
    'blocks.bannerWarning': 'Warning',
    'blocks.callToAction': 'Call to Action',
    'blocks.callsToAction': 'Calls to Action',
    'blocks.codeCss': 'CSS',
    'blocks.codeJavascript': 'Javascript',
    'blocks.codeTypescript': 'Typescript',
    'blocks.form': 'Form Block',
    'blocks.formEnableIntro': 'Enable Intro Content',
    'blocks.formIntro': 'Intro Content',
    'blocks.forms': 'Form Blocks',
    'blocks.promoCard': 'Promo card',
    'blocks.promoCards': 'Promo cards',
    'blocks.promoEyebrowDescription':
      'Small label above the heading: "New", "This month". Optional.',
    'blocks.promoImageDescription':
      'Optional. Wide crops work best: the card is narrow and tall crops push the text out of the panel.',
    'blocks.documentDate': 'Date',
    'blocks.documentLabel': 'Label',
    'blocks.documentLists': 'Document lists',
    'blocks.documentsHeading': 'Heading',
    'blocks.galleries': 'Galleries',
    'blocks.gallery': 'Gallery',
    'blocks.galleryCaption': 'Caption',
    'blocks.galleryCaptionDescription': 'One line under the picture. Optional.',
    'blocks.galleryColumnsDescription':
      'How many across at full width; always one on a phone.',
    'blocks.galleryPicture': 'Picture',
    'blocks.galleryPictures': 'Pictures',
    'blocks.quote': 'Quote',
    'blocks.quoteAttribution': 'Attribution',
    'blocks.quoteAttributionDescription':
      'For a source that is not a person or has no record: a report, a committee. Shown beside the person where both are given.',
    'blocks.quoteCite': 'Cited from',
    'blocks.quoteRecord': 'A checked quote',
    'blocks.quoteRecordDescription':
      'A quote from the records, with its original and its source. Leave it empty to type a saying here instead.',
    'blocks.quoteCiteDescription':
      'The address of where the words are from, if anywhere online.',
    'blocks.quoteSource': 'Who said it',
    'blocks.quoteSourceDescription':
      'A biography; the name links where the record says.',
    'blocks.quoteText': 'The words',
    'blocks.quotes': 'Quotes',
    'blocks.personFacts': 'A person’s facts',
    'blocks.personFactsBiography': 'Whose',
    'blocks.personFactsBiographyDescription':
      'The biography the facts are read from: the portrait, the names, the dates, the role and the tenure.',
    'blocks.personFactsPlural': 'People’s facts',
    'blocks.video': 'Video',
    'blocks.videoPoster': 'Poster',
    'blocks.videoPosterDescription':
      'What is shown in place of the video until the visitor plays it. Without one, a plain control.',
    'blocks.videoTitle': 'Title',
    'blocks.videoTitleDescription':
      'What the control says the video is; read aloud to a screen reader.',
    'blocks.videoUnknown': 'Only a YouTube or Vimeo address can be shown.',
    'blocks.videoUrl': 'Video address',
    'blocks.videoUrlDescription':
      'A YouTube or Vimeo address. Nothing of the player loads until the visitor plays it, and then from the player’s no-tracking address.',
    'blocks.videos': 'Videos',
    'panelPreset.description':
      'How the panel is laid out. The columns, rows, call to action and widget keep their shape whichever is chosen.',
    'panelPreset.groups': 'This layout takes {{count}} columns.',
    'panelPreset.items': 'This layout takes {{count}} rows in a column.',
    'panelPreset.noWidget':
      'This layout has no place for a widget; pick “Links + feature” or remove it.',
    'panelPreset.unknown': 'No layout called “{{layout}}” is offered.',
    'panelPreset.widgetRequired':
      'This layout wants one widget beside the columns.',
    'panelPresets.described': 'Described links',
    'panelPresets.describedDescription':
      'Up to four columns of rows with an icon, a title and one line.',
    'panelPresets.feature': 'Links + feature',
    'panelPresets.featureDescription':
      'Up to four columns and exactly one widget beside them.',
    'panelPresets.links': 'Links',
    'panelPresets.linksDescription': 'One to three plain columns of links.',
    'panelPresets.tiles': 'Tiles',
    'panelPresets.tilesDescription':
      'Two to four rich tiles in one row, each with a picture or an icon.',
    'listing.block': 'Listing',
    'listing.blocks': 'Listings',
    'listing.collectionRequired': 'Pick a collection to list.',
    'listing.filters.albumTags': 'Album tags',
    'listing.filters.beneath': 'Beneath',
    'listing.filters.inside': 'Inside',
    'listing.filters.tags': 'Tags',
    'listing.from': 'From',
    'listing.thisMonth': 'This month, in any year',
    'listing.thisMonthDescription':
      'What fell in the current month of any year: anniversaries. A date known only to the year never does.',
    'listing.thisMonthNotDated':
      'Only a collection whose dates keep their precision can be narrowed to this month.',
    'listing.intro': 'Introduction',
    'listing.limit': 'How many',
    'listing.limitNotTaken': 'This look lays out {{counts}} items.',
    'listing.notListable': 'Nothing lists “{{collection}}”.',
    'listing.selectedDocs': 'Selection',
    'listing.selectedDocsDescription':
      'Hand-picked, in this order. A document nobody may read yet is left out when the page is drawn.',
    'listing.sort': 'Order',
    'listing.sorts.default': 'As the collection orders them',
    'listing.sorts.newest': 'Newest first',
    'listing.sorts.oldest': 'Oldest first',
    'listing.sorts.title': 'By title',
    'listing.populateBy': 'Show',
    'listing.populateByOptions.children': 'The pages beneath this one',
    'listing.populateByOptions.collection': 'A collection',
    'listing.populateByOptions.selection': 'A selection',
    'listing.until': 'Until',
    'listing.variant': 'Look',
    'listing.variantDescription': 'Blank takes the view’s default look.',
    'listing.variantUnknown': 'No look called “{{variant}}” draws a {{view}}.',
    'listing.view': 'View',
    'listing.viewNotFed':
      'A {{view}} cannot show {{collection}}: its items lack what the view needs.',
    'listing.viewRequired': 'Pick a view.',
    'listing.viewUndrawn': 'Nothing draws a {{view}} yet.',
    'listing.views.calendar': 'Calendar',
    'listing.views.cards': 'Cards',
    'listing.views.carousel': 'Carousel',
    'listing.views.gallery': 'Gallery',
    'listing.views.list': 'List',
    'listing.views.map': 'Map',
    'listing.views.schedule': 'Schedule',
    'listing.views.timeline': 'Timeline',
    'listing.variants.agenda': 'Agenda',
    'listing.variants.default': 'Default',
    'listing.variants.month': 'Month grid, with the agenda on a phone',
    'footer.navigation': 'Navigation',
    'footer.social': 'Social',
    'footer.utility': 'Utility',
    'footnote.note': 'Note',
    'footnote.noteDescription':
      'What the note says, such as the source you cite. Its number is set for you.',
    'footnote.plural': 'Footnotes',
    'footnote.singular': 'Footnote',
    'glossary.collectionDescription':
      'Terms a reader may not know, each with a short meaning. To mark one in a text, select the word, press Link and pick its entry here.',
    'glossary.term': 'Term',
    'glossary.termDescription':
      'The word as a text uses it: “photosynthesis”, or “ICMP”.',
    'glossary.expansion': 'Full form',
    'glossary.expansionDescription':
      'For an abbreviation: the words it stands for.',
    'glossary.meaning': 'Meaning',
    'glossary.meaningDescription':
      'One or two sentences in plain words, 240 characters at most.',
    'glossary.page': 'Page that says more',
    'glossary.pageDescription':
      'A page or a post, linked under the meaning. Optional.',
    'glossary.plural': 'Glossary',
    'glossary.singular': 'Glossary term',
    'header.ctaFilled': 'Filled',
    'header.ctaFilledDescription':
      'Filled for the primary action. With two CTAs, make only ONE filled: two competing filled buttons is the commonest way to reduce clicks on both.',
    'header.ctaOutline': 'Outline',
    'header.ctasDescription':
      'Prominent buttons on the right of the bar. Two at most: a third stops being prominent and starts being a menu.',
    'header.groupHeadingDescription':
      'Column heading. Optional: leave blank for an unlabeled column.',
    'header.groupsDescription':
      'Leave the groups empty for a plain link with no dropdown.',
    'header.iconDescription':
      'Optional. An uploaded icon below overrides this.',
    'header.iconUploadDescription':
      'Optional. Overrides the icon above. Use for a crest or logo.',
    'header.itemDescriptionDescription':
      'One line. This is what makes a mega menu useful rather than a long list: it tells someone what they will find before they commit to a click.',
    'header.labelDescription': 'The text on the navigation bar.',
    'header.linkDescription':
      'Optional. Leave this empty for a section that only opens a panel and has no page of its own.',
    'header.noticeDismissibleDescription':
      'Let a visitor close it. Dismissal is remembered per browser against this notice and its text, so editing the message shows it again to everyone.',
    'header.noticeInfo': 'Info',
    'header.noticeToneDescription':
      'Info for news, urgent for a closure or a safety notice. Urgent is deliberately plain rather than red-on-white.',
    'header.noticeUrgent': 'Urgent',
    'header.noticesDescription':
      'Strips above the header, stacked in this order. Drag to reorder: the first row renders on top. For a closure, an appeal, or an event; not for permanent content, which belongs on a page.',
    'header.panelHeadingDescription': 'Optional heading inside the panel.',
    'header.panelIntroDescription':
      'Optional. A sentence or two introducing the section.',
    'header.widgetDescription':
      'Beside the columns: a promo card, or a listing that is always current: the next event, the latest issue. The layout says whether the panel takes one.',
    'hero.highImpact': 'High Impact',
    'hero.lowImpact': 'Low Impact',
    'hero.mediaDescription':
      'Image or video. A video plays muted and looped, with a pause control, and is replaced by the poster below for visitors who prefer reduced motion.',
    'hero.mediumImpact': 'Medium Impact',
    'hero.posterDescription':
      'Only used when the background above is a video. Shown before playback starts, in place of the video under reduced-motion, INSTEAD of the video entirely on narrow viewports and metered connections, and measured to size the text contrast scrim. A video background without a poster falls back to a heavier scrim and shows nothing at all on a phone.',
    'hero.tab': 'Hero',
    'hero.type': 'Type',
    'legal.collectionDescription':
      'Terms, privacy, and cookie policies. Bump the version when the substance changes - that is what triggers re-acceptance.',
    'legal.effectiveDescription': 'The date this version takes effect.',
    'legal.slugCharacters': 'Use lowercase letters, numbers and hyphens only.',
    'legal.slugOneSegment':
      'Enter only the last path segment: “terms”, not “/en/legal/terms”. The locale and /legal/ prefix are added for you.',
    'legal.slugRequired': 'A slug is required.',
    'legal.slugSpaced': 'A slug cannot start or end with whitespace.',
    'legal.typeTaken':
      'A “{{value}}” document already exists. Edit that one, or use “Other” for an additional document.',
    'legal.kindCookies': 'Cookie Policy',
    'legal.kindDescription':
      'What kind of document this is. `terms` is special: it is the one users accept at signup. Only "Other" may be used more than once.',
    'legal.kindOther': 'Other',
    'legal.kindPrivacy': 'Privacy Policy',
    'legal.kindTerms': 'Terms of Use',
    'legal.slugDescription':
      'Type one word: for example, privacy. No slashes. The site builds the full address from it, so this becomes /en/legal/privacy in English and the same path in every other language. Avoid changing it once published: external services link here.',
    'legal.versionDescription':
      'Bump ONLY for substantive change. For Terms this triggers re-acceptance for every user, so a typo fix should not touch it.',
    'legal.featureDescription':
      'The feature the passage this tag opens covers. The check reads what each language’s text covers from these tags; the page prints nothing for it.',
    'legal.featureLabel': 'Covers',
    'legal.featureLabels': 'Feature tags',
    'legal.group': 'Legal',
    'legal.placeholderLabel': 'Placeholder',
    'legal.placeholderLabels': 'Placeholders',
    'legal.placeholderNoteDescription':
      'What is left to do before this text is the organization’s. A document holding a placeholder is not published: remove it once the text is finished.',
    'legal.publishRefused': 'Finish it before publishing. {{reasons}}',
    'legal.valueNameDescription':
      'A name the platform decides (it fills the value each time the document is saved, for example accountRecoveryDays), or one of the site’s own (for example postalAddress).',
    'legal.valueDescription':
      'What the text states. For a name the platform decides, it is filled when the document is saved; for one of the site’s own, write it here, in this language. Empty or in [brackets], it keeps the document from being published.',
    'legal.check.checking': 'Checking…',
    'legal.check.couldNotCheck': 'Could not check it right now.',
    'legal.check.dropped': 'Covered, and now switched off: {{features}}.',
    'legal.check.heading': 'Checked against the configuration',
    'legal.check.moved':
      '{{label}}: it states {{stated}}; the configuration now says {{now}}.',
    'legal.check.movedGone':
      '{{label}}: it states {{stated}}; the setting no longer applies.',
    'legal.check.placeholder':
      'It still holds a placeholder{{where}}: remove it once the text is the organization’s.',
    'legal.check.readyToPublish':
      'Nothing keeps it from being published, and it covers what is switched on.',
    'legal.check.refreshed':
      'A draft states the configuration’s values: read it and publish it.',
    'legal.check.uncovered': 'Switched on, and not covered: {{features}}.',
    'legal.check.unfilled': 'Values still to fill{{where}}: {{names}}.',
    'legal.check.upToDate':
      'It states what the configuration decides and covers what is switched on.',
    'legal.nudges.none': 'There is none yet.',
    'legal.nudges.publishCookies': 'Publish the cookie policy',
    'legal.nudges.publishOther': 'Publish “{{title}}”',
    'legal.nudges.publishPrivacy': 'Publish the privacy policy',
    'legal.nudges.publishTerms': 'Publish the terms of use',
    'link.appearanceDefault': 'Default',
    'link.appearanceDescription': 'Choose how the link should be rendered.',
    'link.appearanceOutline': 'Outline',
    'link.document': 'Document to link to',
    'link.internal': 'Internal link',
    'link.label': 'Label',
    'link.optionalDescription':
      'Leave every field blank to omit this link entirely.',
    'link.titleDescription':
      'Summary of the link that will appear as a tooltip',
    'link.url': 'URL',
    /** The panel's controls and row labels, used by the client components. */
    'panel.poster.alreadySet':
      'A poster is already set. Clear it first if you want to replace it.',
    'panel.poster.alt': 'Video background still frame',
    'panel.poster.couldNotLoad': 'Could not load the video record.',
    'panel.poster.couldNotSave':
      'The poster could not be saved to the media library.',
    'panel.poster.frameNotDecoded': 'The video could not be decoded here.',
    'panel.poster.frameNotEncoded': 'The frame could not be encoded.',
    'panel.poster.generate': 'Generate poster from video',
    'panel.poster.generated': 'Poster generated. Save the page to keep it.',
    'panel.poster.generating': 'Generating…',
    'panel.poster.loading': 'Loading the video…',
    'panel.poster.noCanvas': 'This browser would not provide a canvas.',
    'panel.poster.noFile': 'That media item has no file.',
    'panel.poster.noId': 'The poster uploaded but returned no id.',
    'panel.poster.notVideo': 'The background above is not a video.',
    'panel.poster.pickVideo': 'Pick a video background above first.',
    'panel.poster.uploading': 'Uploading the poster…',
    'panel.poster.wentWrong': 'Something went wrong.',
    'panel.rows.callToAction': 'Call to action',
    'panel.rows.columns': ' ({{count}} columns)',
    'panel.rows.filled': 'filled',
    'panel.rows.navItem': 'Nav item',
    'panel.rows.notice': 'Notice',
    'panel.rows.outline': 'outline',
    'panel.rows.plainLink': ' (plain link)',
    'panel.rows.rowItem': 'Row Item',
    'panel.rows.urgentNotice': 'Urgent notice',
    'formAnswers.answerDescription':
      'Shown the moment this option is chosen: where the answer to such a question already is, in a sentence. The visitor may still write.',
    'formAnswers.answerLinkLabelDescription':
      'The link’s words, e.g. "Visit the shop". Empty: "Open the page".',
    'formAnswers.suggestPagesDescription':
      'While a visitor writes a long answer, offer up to three pages of the site that may already answer it, from the words they write. The words are looked up and not kept; the form is sent as ever.',
    'formAnswers.answerUrlDescription':
      'The page that answers, as a site path (/store) or a full address. A path is opened in the visitor’s language.',
    'formRoutes.deleteRefused':
      'This form has submissions ({{count}}), which cannot be kept without it. Delete them first, or keep the form and take it off its pages.',
    'formRoutes.doNotRecordSender': 'Do not record who sent it',
    'formRoutes.doNotRecordSenderDescription':
      'A submission from a signed-in member is linked to their account, and the form tells them so. Check this to keep submissions from this form unlinked.',
    'formRoutes.equalsDescription':
      'The answer that sends it here: an option’s value, as the field stores it.',
    'formRoutes.fieldDescription':
      'The name of the field whose answer decides. Empty: every submission.',
    'formRoutes.keepForDescription':
      'How long a submission is kept before it is deleted: it holds a name, an address and what the visitor wrote. Checked once a day.',
    'formRoutes.keepFor180': '180 days',
    'formRoutes.keepFor30': '30 days',
    'formRoutes.keepFor365': 'One year',
    'formRoutes.keepFor730': 'Two years',
    'formRoutes.keepFor90': '90 days',
    'formRoutes.keepForForever': 'For ever',
    'formRoutes.localeDescription':
      'The language of the page the form was sent from, which its acknowledgment is written in.',
    'formRoutes.routesDescription':
      'Who on staff is written to when the form is sent, by what the visitor chose. Every route that matches is used; a route with no field matches every submission. The visitor’s own acknowledgment is one of the Emails above, sent to the address they gave.',
    'formRoutes.signedInAs': 'Signed in as',
    'formRoutes.signedInAsDescription':
      'The account that was signed in when this was sent. Empty: not signed in, or the form does not record who sent it.',
    'formRoutes.toDescription': 'Where the notice goes.',
    'pages.pathDescription':
      'The page’s address on the site, from its parent’s and its own slug. Moving or renaming a page changes it, and the pages beneath follow.',
    'pages.slugDescription':
      'The last part of the page’s address. From the title when left empty; unique among the pages under the same parent.',
    'posts.authorsDescription':
      'Who may edit this post. Not the byline: a reader sees the biographies below.',
    'posts.bylineDescription': 'Whose names the post is shown under.',
    'posts.printedByline': 'Names without a biography',
    'posts.printedBylineDescription':
      'For an author who has no biography: the name as it is shown, after any biographies above.',
    'redirects.byHand': 'Made by hand',
    'redirects.byMove': 'Left by a moved page',
    'redirects.fromDescription':
      'The path visitors arrive at, without the language: /visit, not /en/visit. It applies in every language.',
    'redirects.originDescription':
      'Made by hand, or left by the platform when a page moved. A rule the platform left is removed by itself when the page moves back or the address is taken; change it, and it is yours to keep.',
    'search.authors': 'Author names',
    'search.authorsDescription':
      'Flattened author names, for finding "the article by X". Generated on sync.',
    'search.body': 'Body text',
    'search.bodyDescription':
      'Flattened plain text from the document body, for searching inside content. Generated on sync - editing it here changes nothing and will be overwritten.',
    'search.collectionDescription':
      'Generated search index. Rows are written by the sync hooks - editing one here changes nothing and is overwritten on the next save of the source document. Use the Reindex button after changing which collections are indexed.',
    'search.description': 'Description',
    'search.image': 'Image',
    'search.tags': 'Tags',
    'search.title': 'Title',
    'search.wallDescription':
      'Who may read the source document, when it is restricted; empty means everyone. Copied on sync.',
    'tabs.content': 'Content',
    'tabs.meta': 'Meta',
    'widths.full': 'Full',
    'widths.half': 'Half',
    'widths.oneQuarter': 'One Quarter',
    'widths.oneThird': 'One Third',
    'widths.threeQuarters': 'Three Quarters',
    'widths.twoThirds': 'Two Thirds',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
