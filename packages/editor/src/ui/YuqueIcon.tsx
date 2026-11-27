import { BriefcaseBusiness, FlaskConical, House, Shapes } from 'lucide-react';
import { assetUrl } from '../editor/lake';

// The pinned Lake stylesheet already ships these coloured illustrations locally.
const lakeImages = {
  book: '/lake/assets/8cd7aae9dff553d7.svg',
  group: '/lake/assets/c85b79eca54de7b4.svg',
  design: '/lake/assets/6e34ce7c5e825aec.svg',
  notes: '/lake/assets/9c18a42009fba9c6.svg',
};

const lucideIcons = {
  home: House,
  work: BriefcaseBusiness,
  research: FlaskConical,
  template: Shapes,
};

type SpriteIcon = 'document' | 'search' | 'plus' | 'more' | 'copy' | 'move' | 'history' | 'export' |
  'delete' | 'edit' | 'check' | 'code' | 'fold' | 'unfold' | 'settings' | 'drag';
export type YuqueIconName = SpriteIcon | keyof typeof lakeImages | keyof typeof lucideIcons;

type Props = { name: YuqueIconName; size?: number; className?: string };

export function YuqueIcon({ name, size = 16, className }: Props) {
  const props = { className, width: size, height: size, 'data-yuque-icon': name, 'aria-hidden': true, focusable: false } as const;

  if (Object.hasOwn(lakeImages, name)) {
    return <svg {...props} viewBox="0 0 24 24"><image href={assetUrl(lakeImages[name as keyof typeof lakeImages])} width="24" height="24" /></svg>;
  }

  if (Object.hasOwn(lucideIcons, name)) {
    const Glyph = lucideIcons[name as keyof typeof lucideIcons];
    return <Glyph {...props} />;
  }

  return <svg {...props} fill="currentColor"><use href={`${assetUrl('yuque-icons.svg')}#${name}`} width="100%" height="100%" /></svg>;
}

export default YuqueIcon;
