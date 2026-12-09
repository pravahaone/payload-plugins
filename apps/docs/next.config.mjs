import { createMDX } from 'fumadocs-mdx/next'

const withMDX = createMDX()

// The path the site is served under, where it is not a host's root: a
// project's GitHub Pages address. Empty anywhere else.
const basePath = process.env.DOCS_BASE_PATH || ''

/** @type {import('next').NextConfig} */
const config = {
  // A repository keeps its own rules for coding agents; `next dev` would
  // otherwise write a managed AGENTS.md of them, and of upgrade reminders,
  // beside this file.
  agentRules: false,
  experimental: { agentUpgrade: false },
  basePath,
  // The search dialog fetches its index by URL, which Next does not prefix.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // Every page is written out at build time, so any static host serves it.
  output: 'export',
  reactStrictMode: true,
  // A page is a folder's index file, which every static host finds.
  trailingSlash: true,
}

export default withMDX(config)
