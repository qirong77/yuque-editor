import { useEffect, useMemo, useRef, useState } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { X } from 'lucide-react';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import { Dialog } from '@qirong7777/yuque-editor/ui';
import type { TreeEntry } from './model';

type Props = {
  entries: TreeEntry[];
  bookTitle: string;
  onOpen: (id: string) => Promise<void>;
  onClose: () => void;
};

export default function LibrarySearch({ entries, bookTitle, onOpen, onClose }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const documents = useMemo(() => {
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    return entries.filter(entry => entry.kind === 'doc').map(entry => {
      const parts = [];
      const seen = new Set<string>();
      let parent = entry.parentId && byId.get(entry.parentId);
      while (parent && !seen.has(parent.id)) {
        seen.add(parent.id);
        parts.push(parent.title);
        parent = parent.parentId && byId.get(parent.parentId);
      }
      const path = [bookTitle, ...parts.reverse()];
      return { entry, path: path.join(' / '), searchable: [...path, entry.title].join('/').toLocaleLowerCase() };
    });
  }, [entries, bookTitle]);
  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase().replace(/\s*\/\s*/g, '/');
    return documents.filter(doc => doc.searchable.includes(term));
  }, [documents, query]);
  const active = Math.min(index, results.length - 1);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active, query]);

  return <Dialog className="library-search-dialog" aria-label="搜索文档" onClose={onClose} dismissOnBackdrop>
    <div className="library-search-field"><YuqueIcon name="search" size={19} /><TextInput plain role="combobox" aria-label="搜索文档" aria-controls="library-results" aria-expanded="true" aria-activedescendant={active >= 0 ? `library-result-${active}` : undefined} placeholder="搜索文档标题或路径" value={query} onChange={event => { setQuery(event.target.value); setIndex(0); }} onKeyDown={event => {
      if (event.nativeEvent.isComposing || !results.length) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        void onOpen(results[active].entry.id);
      }
    }} /><button className="library-icon-button" aria-label="关闭搜索" onClick={onClose}><X size={16} /></button></div>
    <div ref={list} className="library-results" role="listbox" aria-label="文档" id="library-results">
      {results.map(({ entry, path }, i) => <button id={`library-result-${i}`} key={entry.id} role="option" aria-selected={i === active} tabIndex={-1} onClick={() => void onOpen(entry.id)}><YuqueIcon name="document" size={17} /><span><strong>{entry.title}</strong><small>{path}</small></span></button>)}
    </div>
    {!results.length && <p className="library-hint">没有找到相关文档</p>}
  </Dialog>;
}
