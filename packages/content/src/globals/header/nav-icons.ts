// No imports, so the admin bundle does not load `lucide-react` for a list of
// names.

export type NavIconOption = { label: string; value: string }

/**
 * The icons a navigation row may show: a chosen few of Lucide's, sorted by
 * label. Each value must be a Lucide export name; a wrong one is no type
 * error but a missing icon.
 *
 * Not annotated, so each `value` keeps its literal type and the generated
 * types make the icon field a union of these names; `satisfies` checks the
 * shape without widening it.
 */
export const NAV_ICONS = [
  { label: 'Accessibility', value: 'Accessibility' },
  { label: 'Award', value: 'Award' },
  { label: 'Baby', value: 'Baby' },
  { label: 'Bed', value: 'Bed' },
  { label: 'Bell', value: 'Bell' },
  { label: 'Book', value: 'Book' },
  { label: 'Book (open)', value: 'BookOpen' },
  { label: 'Bookmark', value: 'Bookmark' },
  { label: 'Building', value: 'Building2' },
  { label: 'Bus', value: 'Bus' },
  { label: 'Calendar', value: 'Calendar' },
  { label: 'Calendar (days)', value: 'CalendarDays' },
  { label: 'Camera', value: 'Camera' },
  { label: 'Car', value: 'Car' },
  { label: 'Clipboard list', value: 'ClipboardList' },
  { label: 'Clock', value: 'Clock' },
  { label: 'Compass', value: 'Compass' },
  { label: 'Document', value: 'FileText' },
  { label: 'Download', value: 'Download' },
  { label: 'Feather', value: 'Feather' },
  { label: 'Flag', value: 'Flag' },
  { label: 'Flame', value: 'Flame' },
  { label: 'Flower', value: 'Flower2' },
  { label: 'Gift', value: 'Gift' },
  { label: 'Globe', value: 'Globe' },
  { label: 'Graduation cap', value: 'GraduationCap' },
  { label: 'Hand coins', value: 'HandCoins' },
  { label: 'Handshake', value: 'Handshake' },
  { label: 'Headphones', value: 'Headphones' },
  { label: 'Heart', value: 'Heart' },
  { label: 'Heart (hands)', value: 'HeartHandshake' },
  { label: 'Help', value: 'CircleHelp' },
  { label: 'House', value: 'House' },
  { label: 'Image', value: 'Image' },
  { label: 'Info', value: 'Info' },
  { label: 'Languages', value: 'Languages' },
  { label: 'Leaf', value: 'Leaf' },
  { label: 'Library', value: 'Library' },
  { label: 'Lightbulb', value: 'Lightbulb' },
  { label: 'Location pin', value: 'MapPin' },
  { label: 'Mail', value: 'Mail' },
  { label: 'Message', value: 'MessageCircle' },
  { label: 'Microphone', value: 'Mic' },
  { label: 'Music', value: 'Music' },
  { label: 'Newspaper', value: 'Newspaper' },
  { label: 'Phone', value: 'Phone' },
  { label: 'Piggy bank', value: 'PiggyBank' },
  { label: 'Play', value: 'Play' },
  { label: 'Presentation', value: 'Presentation' },
  { label: 'Quote', value: 'Quote' },
  { label: 'Receipt', value: 'Receipt' },
  { label: 'Route', value: 'Route' },
  { label: 'Scroll', value: 'Scroll' },
  { label: 'Search', value: 'Search' },
  { label: 'Shield', value: 'Shield' },
  { label: 'Shopping bag', value: 'ShoppingBag' },
  { label: 'Soup', value: 'Soup' },
  { label: 'Sparkles', value: 'Sparkles' },
  { label: 'Sprout', value: 'Sprout' },
  { label: 'Star', value: 'Star' },
  { label: 'Store', value: 'Store' },
  { label: 'Sun', value: 'Sun' },
  { label: 'Sunrise', value: 'Sunrise' },
  { label: 'Target', value: 'Target' },
  { label: 'Tent', value: 'Tent' },
  { label: 'Ticket', value: 'Ticket' },
  { label: 'Tree', value: 'TreePine' },
  { label: 'Users', value: 'Users' },
  { label: 'Utensils', value: 'Utensils' },
  { label: 'Video', value: 'Video' },
  { label: 'Wallet', value: 'Wallet' },
] as const satisfies readonly NavIconOption[]

/** The literal union the generated Payload types use for the icon field. */
export type NavIconName = (typeof NAV_ICONS)[number]['value']

export const NAV_ICON_VALUES: readonly NavIconName[] = NAV_ICONS.map(
  (icon) => icon.value,
)
