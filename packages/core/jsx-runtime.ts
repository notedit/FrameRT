import { Group, type Scene } from "./index";
export namespace JSX {
  export type Element = Scene;
  export interface ElementChildrenAttribute {
    children: unknown;
  }
}
export function jsx<T>(component: (props: T) => Scene, props: T) {
  return component(props);
}
export { jsx as jsxs, Group as Fragment };
