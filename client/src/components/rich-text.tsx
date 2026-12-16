import { Fragment, type ReactNode } from 'react';

const TOKEN = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;

/**
 * Renders the small inline subset the assistant actually uses: **bold** and
 * `inline code`. Everything else stays literal text — no HTML injection and no
 * markdown dependency.
 */
export function renderRichText(content: string): ReactNode[] {
  return content.split(TOKEN).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={index} className="chat-code">
          {part.slice(1, -1)}
        </code>
      );
    }

    return <Fragment key={index}>{part}</Fragment>;
  });
}
