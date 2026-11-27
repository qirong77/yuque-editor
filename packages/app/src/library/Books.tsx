import { useLayoutEffect, useRef, useState } from 'react';
import { TextInput } from '@qirong7777/yuque-editor/ui';
import { Dialog } from '@qirong7777/yuque-editor/ui';
import { ChoiceGroup } from '@qirong7777/yuque-editor/ui';
import BookIcon, { bookIcons } from './BookIcon';
import type { useLibrary } from './model';

type Props = {
  mode: 'create' | 'edit';
  store: ReturnType<typeof useLibrary>;
  beforeSwitch: () => Promise<boolean>;
  onChange: () => void;
  onClose: () => void;
};

export default function BookDialog({ mode, store, beforeSwitch, onChange, onClose }: Props) {
  const editing = mode === 'edit';
  const [title, setTitle] = useState(editing ? store.book.title : '');
  const [icon, setIcon] = useState(editing ? store.book.icon : 'book');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancelDelete = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { if (deleting) cancelDelete.current?.focus(); }, [deleting]);

  const submit = async () => {
    if (busy || (!deleting && !title.trim())) return;
    setBusy(true);
    setError('');
    try {
      if ((deleting || !editing) && !await beforeSwitch()) return;
      const saved = deleting ? store.removeBook(store.book.id) : editing
        ? store.updateBook(store.book.id, title.trim(), icon) : store.createBook(title.trim(), icon);
      if (!saved) { setError(deleting ? '无法删除此知识库' : '无法保存知识库，请检查名称后重试'); return; }
      onClose();
      if (deleting || !editing) onChange();
    } finally { setBusy(false); }
  };

  return <Dialog className="library-dialog library-book-dialog" aria-labelledby="book-dialog-heading"
    onClose={() => { if (!busy) onClose(); }}>
    <h3 id="book-dialog-heading">{deleting ? '删除知识库？' : editing ? '编辑知识库' : '新建知识库'}</h3>
    <form noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
      {deleting ? <p>确定删除「{store.book.title}」和其中的所有文档及分组？删除后无法恢复。</p> : <>
        <label htmlFor="book-title">名称</label>
        <TextInput id="book-title" required value={title} onChange={event => setTitle(event.target.value)} placeholder="知识库名称" />
        <ChoiceGroup label="图标" variant="icons" value={icon} onChange={setIcon} options={bookIcons.map(item => ({
          value: item.id, label: item.label, icon: <BookIcon icon={item.id} size={19} />,
        }))} />
      </>}
      {error && <p role="alert">{error}</p>}
      <footer>
        {editing && !deleting && store.books.length > 1 && <button type="button" className="library-book-remove" onClick={() => { setError(''); setDeleting(true); }}>删除知识库</button>}
        <button ref={cancelDelete} type="button" disabled={busy} onClick={onClose}>取消</button>
        <button className={deleting ? 'library-delete-button' : 'library-book-save'} disabled={busy || (!deleting && !title.trim())}>{deleting ? '确认删除' : editing ? '保存' : '创建'}</button>
      </footer>
    </form>
  </Dialog>;
}
