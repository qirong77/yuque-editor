import { useState } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { ArrowLeft, ChevronRight, Link2, Link2Off, Waypoints, X } from 'lucide-react';
import { YuqueIcon } from '@qirong7777/yuque-editor/ui';
import { Dialog } from '@qirong7777/yuque-editor/ui';
import BookIcon from '../library/BookIcon';
import type { useLibrary } from '../library/model';
import './network.css';

type Props = { store: ReturnType<typeof useLibrary>; onClose: () => void; onOpen: (bookId: string, id: string) => void };

export default function KnowledgeNetwork({ store, onClose, onOpen }: Props) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const doc = store.active;
  if (!doc) return null;
  const docs = store.books.flatMap(book => store.entriesForBook(book.id).filter(entry => entry.kind === 'doc' && entry.id !== doc.id).map(entry => ({ entry, book })));
  const related = new Set(doc.relatedIds);
  const neighbors = docs.filter(({ entry }) => related.has(entry.id) || entry.relatedIds?.includes(doc.id));
  const parent = store.treeEntries.find(entry => entry.id === doc.parentId);
  const candidates = docs.filter(({ entry, book }) => book.id === store.book.id && entry.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const toggle = (id: string) => store.setRelatedIds(doc.id, related.has(id) ? [...related].filter(relatedId => relatedId !== id) : [...related, id]);

  return <Dialog className="knowledge-network" aria-labelledby="network-title" onClose={onClose} dismissOnBackdrop>
    <div className="network-shell">
      <header><Waypoints size={20} /><h2 id="network-title">知识网络</h2><button onClick={onClose} aria-label="关闭知识网络"><X size={18} /></button></header>
      {picking ? <>
        <div className="network-tools"><button onClick={() => setPicking(false)}><ArrowLeft size={15} />返回</button><h3>关联文档</h3></div>
        <label className="network-search"><YuqueIcon name="search" size={16} /><TextInput plain autoFocus placeholder="搜索当前知识库文档" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <div className="network-pick-list">{candidates.map(({ entry }) => <button key={entry.id} aria-pressed={related.has(entry.id)} onClick={() => toggle(entry.id)}><YuqueIcon name="document" size={16} /><span>{entry.title}</span>{related.has(entry.id) ? <YuqueIcon name="check" size={16} /> : <YuqueIcon name="plus" size={15} />}</button>)}
          {!candidates.length && <p>{search ? '没有找到匹配的文档' : '当前知识库还没有其他文档'}</p>}
        </div>
      </> : <>
        <div className="network-tools"><span className="network-path"><BookIcon icon={store.book.icon} size={16} />{store.book.title}{parent && <><ChevronRight size={12} /><YuqueIcon name={parent.kind === 'folder' ? 'group' : 'document'} size={14} />{parent.title}</>}</span>
          <button onClick={() => { setSearch(''); setPicking(true); }}><YuqueIcon name="plus" size={15} />关联文档</button></div>
        <div className="network-canvas"><div className="network-graph">
          <div className="network-current"><YuqueIcon name="document" size={20} /><span>{doc.title}</span></div>
          <ul className="network-links">{neighbors.map(({ book, entry }) => {
            const outgoing = related.has(entry.id), incoming = entry.relatedIds?.includes(doc.id);
            return <li key={entry.id}><div className="network-neighbor"><button data-tooltip={`打开${entry.title}`} onClick={() => onOpen(book.id, entry.id)}>
              <YuqueIcon name="document" size={15} /><span>{entry.title}<small>{incoming ? outgoing ? '相互关联' : '关联到本文' : '本文关联'}{book.id !== store.book.id && ` · ${book.title}`}</small></span></button>
              {outgoing && <button aria-label={`解除与${entry.title}的关联`} data-tooltip="解除关联" onClick={() => toggle(entry.id)}><Link2Off size={14} /></button>}</div></li>;
          })}{!neighbors.length && <li><button className="network-add-node" onClick={() => setPicking(true)}><Link2 size={15} />关联第一篇文档</button></li>}</ul>
        </div></div>
      </>}
    </div>
  </Dialog>;
}
