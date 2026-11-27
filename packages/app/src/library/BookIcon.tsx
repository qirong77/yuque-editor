import { YuqueIcon, type YuqueIconName } from '@qirong7777/yuque-editor/ui';

export const bookIcons = [
  { id: 'book', label: '书籍' },
  { id: 'work', label: '工作' },
  { id: 'notes', label: '笔记' },
  { id: 'design', label: '设计' },
  { id: 'code', label: '开发' },
  { id: 'research', label: '研究' },
] as const satisfies readonly { id: YuqueIconName; label: string }[];

export default function BookIcon({ icon, size = 20, className }: { icon: string; size?: number; className?: string }) {
  const name = bookIcons.find(option => option.id === icon)?.id ?? 'book';
  return <YuqueIcon name={name} size={size} className={className} />;
}
