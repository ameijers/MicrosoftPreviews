/** 'Microsoft Teams: Foo' → 'Foo' for the narrow bars (the tooltip keeps the full title). */
export function shortTitle(title: string): string {
  const m = /^([^:.!?]{2,60}):\s+(.{8,})$/.exec(title);
  return m ? m[2]! : title;
}
