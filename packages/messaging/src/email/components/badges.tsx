import { Fragment } from 'react'
import { Img, Link, Section } from 'react-email'

import { ALT_IN_TEXT } from '../render-email'

/**
 * A row of linked badges set side by side and centered (a store's or a
 * wallet's own "Add to" art), each sized explicitly, since a client that
 * ignores styles still honors the attributes. The alt text is the link's
 * words where images are blocked and in the text part (`ALT_IN_TEXT`),
 * so it says what the link does.
 */
export const Badges = ({
  items,
}: {
  items: {
    alt: string
    height: number
    href: string
    src: string
    width: number
  }[]
}) => (
  <Section style={{ margin: '0 0 16px', textAlign: 'center' }}>
    {items.map((item, index) => (
      <Fragment key={item.href}>
        {index > 0 ? ' ' : null}
        <Link
          href={item.href}
          style={{ display: 'inline-block', margin: '4px 6px' }}
        >
          <Img
            {...{ [ALT_IN_TEXT]: true }}
            alt={item.alt}
            height={item.height}
            src={item.src}
            style={{
              border: 0,
              display: 'block',
              height: item.height,
              width: item.width,
            }}
            width={item.width}
          />
        </Link>
      </Fragment>
    ))}
  </Section>
)
