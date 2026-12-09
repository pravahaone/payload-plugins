import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'

export const baseOptions = (): BaseLayoutProps => ({
  nav: { title: 'Payload plugins' },
  links: [{ text: 'Guides', url: '/docs', active: 'nested-url' }],
  githubUrl: 'https://github.com/pravahaone/payload-plugins',
})
