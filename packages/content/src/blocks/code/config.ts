import { CodeBlock } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { tr } from '../../translations/labels'

export const Code: Block = {
  slug: 'code',
  interfaceName: 'CodeBlock',
  fields: [
    {
      name: 'language',
      type: 'select',
      defaultValue: 'typescript',
      options: [
        {
          label: tr('content:blocks.codeTypescript'),
          value: 'typescript',
        },
        {
          label: tr('content:blocks.codeJavascript'),
          value: 'javascript',
        },
        {
          label: tr('content:blocks.codeCss'),
          value: 'css',
        },
      ],
    },
    {
      name: 'code',
      type: 'code',
      label: false,
      required: true,
    },
  ],
  // Written in Markdown as a fenced block, ```` ```javascript ````: Payload's
  // own converter, the one its premade code block carries.
  jsx: CodeBlock().jsx,
}
