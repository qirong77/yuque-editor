import { useEffect, useState } from 'react';
import { TextArea } from '../ui/TextField';
import Dialog from '../ui/Dialog';

export default function ManualCopy() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const value: unknown = (event as CustomEvent).detail;
      if (typeof value === 'string') setText(value);
    };
    window.addEventListener('lake-manual-copy', open);
    return () => window.removeEventListener('lake-manual-copy', open);
  }, []);
  if (text === null) return null;
  return <Dialog className="manual-copy" aria-labelledby="manual-copy-title" onClose={() => setText(null)}>
    <h3 id="manual-copy-title">手动复制</h3>
    <label>按 {navigator.platform.includes('Mac') ? '⌘C' : 'Ctrl+C'} 复制选中的内容
      <TextArea readOnly value={text} rows={4} onFocus={event => event.currentTarget.select()} />
    </label>
    <button type="button" className="mode-button" onClick={() => setText(null)}>完成</button>
  </Dialog>;
}
