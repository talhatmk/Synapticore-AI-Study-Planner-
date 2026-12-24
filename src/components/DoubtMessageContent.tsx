import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface DoubtMessageContentProps {
  content: string;
  isUser?: boolean;
}

function renderInlineFormatting(text: string, isUser: boolean): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong
          key={`b_${keyIdx++}`}
          className={
            isUser
              ? 'font-semibold text-white'
              : 'font-semibold text-slate-950 dark:text-white'
          }
        >
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`c_${keyIdx++}`}
          className={`px-1.5 py-0.5 rounded font-mono text-[0.85em] ${
            isUser
              ? 'bg-indigo-700/80 text-indigo-50'
              : 'bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('$') && token.endsWith('$')) {
      tokens.push(
        <span
          key={`m_${keyIdx++}`}
          className={`font-mono text-[0.9em] ${
            isUser ? 'text-indigo-50' : 'text-indigo-700 dark:text-indigo-300'
          }`}
        >
          {token.slice(1, -1)}
        </span>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

const CodeBlock: React.FC<{ code: string; language?: string }> = ({ code, language }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950 text-slate-100">
      <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const DoubtMessageContent: React.FC<DoubtMessageContentProps> = ({
  content,
  isUser = false,
}) => {
  const segments: Array<{ type: 'text' | 'code'; value: string; lang?: string }> = [];
  const codeFenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = codeFenceRegex.exec(content)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ type: 'text', value: content.slice(lastIdx, match.index) });
    }
    segments.push({
      type: 'code',
      lang: match[1] || undefined,
      value: match[2].replace(/\n$/, ''),
    });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < content.length) {
    segments.push({ type: 'text', value: content.slice(lastIdx) });
  }

  return (
    <div className="space-y-2 text-sm leading-relaxed break-words">
      {segments.map((seg, sIdx) => {
        if (seg.type === 'code') {
          return <CodeBlock key={`code_${sIdx}`} code={seg.value} language={seg.lang} />;
        }

        const lines = seg.value.split('\n');
        const blocks: React.ReactNode[] = [];
        let listItems: { ordered: boolean; items: string[] } | null = null;

        const flushList = (keyPrefix: string) => {
          if (!listItems) return;
          const Tag = listItems.ordered ? 'ol' : 'ul';
          blocks.push(
            <Tag
              key={keyPrefix}
              className={`space-y-1 pl-5 ${
                listItems.ordered ? 'list-decimal' : 'list-disc'
              }`}
            >
              {listItems.items.map((item, iIdx) => (
                <li key={`${keyPrefix}_${iIdx}`} className="leading-relaxed">
                  {renderInlineFormatting(item, isUser)}
                </li>
              ))}
            </Tag>,
          );
          listItems = null;
        };

        lines.forEach((rawLine, lIdx) => {
          const line = rawLine.trim();
          if (!line) {
            flushList(`list_${sIdx}_${lIdx}`);
            return;
          }

          const orderedMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
          const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
          const headingMatch = line.match(/^#{1,4}\s+(.*)$/);

          if (orderedMatch) {
            if (!listItems || !listItems.ordered) {
              flushList(`list_${sIdx}_${lIdx}`);
              listItems = { ordered: true, items: [] };
            }
            listItems.items.push(orderedMatch[2]);
            return;
          }

          if (bulletMatch) {
            if (!listItems || listItems.ordered) {
              flushList(`list_${sIdx}_${lIdx}`);
              listItems = { ordered: false, items: [] };
            }
            listItems.items.push(bulletMatch[1]);
            return;
          }

          flushList(`list_${sIdx}_${lIdx}`);

          if (headingMatch) {
            blocks.push(
              <p
                key={`h_${sIdx}_${lIdx}`}
                className={`font-display font-semibold pt-1 ${
                  isUser ? 'text-white' : 'text-slate-900 dark:text-white'
                }`}
              >
                {renderInlineFormatting(headingMatch[1], isUser)}
              </p>,
            );
            return;
          }

          blocks.push(
            <p key={`p_${sIdx}_${lIdx}`}>{renderInlineFormatting(line, isUser)}</p>,
          );
        });

        flushList(`list_end_${sIdx}`);
        return <React.Fragment key={`seg_${sIdx}`}>{blocks}</React.Fragment>;
      })}
    </div>
  );
};
