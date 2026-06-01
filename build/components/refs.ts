import { cssVarName } from '../web';
import { kotlinObj, kotlinVal, camel as androidCamel } from '../android';
import { swiftType_, swiftLet, camel as iosCamel } from '../ios';
import type { SlotCategory } from './types';

/** Web: a CSS var() expression. CSS vars self-theme — no theme parameter needed. */
export function webRef(category: SlotCategory, path: string[]): string {
  return `var(${cssVarName(['semantic', category, ...path])})`;
}

/**
 * Android accessor expression for a semantic token. Caller assumes the
 * emitted file has `val colors = LocalSemanticColors.current` in scope.
 */
export function androidRef(category: SlotCategory, path: string[]): string {
  if (category === 'colors') {
    return `colors.${androidCamel(path.join('-'))}`;
  }
  if (category === 'typography') {
    const scale = androidCamel(path.slice(0, -1).join('-'));
    const field = androidCamel(path[path.length - 1]);
    return `SemanticTypography.${scale}.${field}`;
  }
  const root = category === 'spacing' ? 'SemanticSpacing' : 'SemanticShape';
  const containers = path.slice(0, -1).map(kotlinObj).join('.');
  const leaf = kotlinVal(path[path.length - 1]);
  return `${root}.${containers}.${leaf}`;
}

/**
 * iOS accessor expression for a semantic token. Caller assumes `colors`
 * (a `SemanticColors` instance) is a parameter in scope.
 */
export function iosRef(category: SlotCategory, path: string[]): string {
  if (category === 'colors') {
    return `colors.${iosCamel(path.join('-'))}`;
  }
  if (category === 'typography') {
    const scale = iosCamel(path.slice(0, -1).join('-'));
    const field = iosCamel(path[path.length - 1]);
    return `SemanticTypography.${scale}.${field}`;
  }
  const root = category === 'spacing' ? 'SemanticSpacing' : 'SemanticShape';
  const containers = path.slice(0, -1).map(swiftType_).join('.');
  const leaf = swiftLet(path[path.length - 1]);
  return `${root}.${containers}.${leaf}`;
}
