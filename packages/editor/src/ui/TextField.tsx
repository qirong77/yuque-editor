import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import './controls.css';

type Appearance = { plain?: boolean };
const fieldClass = (plain?: boolean, extra?: string) => ['ui-text-field', plain && 'ui-text-plain', extra].filter(Boolean).join(' ');

export const TextInput = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'> & Appearance>(function TextInput(
  { plain, className, ...props }, ref,
) {
  return <input autoComplete="off" {...props} ref={ref} className={fieldClass(plain, className)} />;
});

export const TextArea = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<'textarea'> & Appearance>(function TextArea(
  { plain, className, ...props }, ref,
) {
  return <textarea {...props} ref={ref} className={fieldClass(plain, className)} />;
});
