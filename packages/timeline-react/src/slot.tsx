import {
  Children,
  cloneElement,
  createElement,
  isValidElement,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react"

type SlotProps = HTMLAttributes<HTMLElement> & {
  children?: ReactNode
}

/** Merge props onto a single child element (Radix-style asChild). */
export function Slot({ children, ...props }: SlotProps) {
  if (!isValidElement(children)) return null
  const child = children as ReactElement<Record<string, unknown>>
  const childProps = child.props
  const merged: Record<string, unknown> = { ...props }
  for (const key of Object.keys(props)) {
    const p = (props as Record<string, unknown>)[key]
    const c = childProps[key]
    if (key === "className" && typeof p === "string" && typeof c === "string") {
      merged.className = [c, p].filter(Boolean).join(" ")
    } else if (
      key === "style" &&
      p &&
      c &&
      typeof p === "object" &&
      typeof c === "object"
    ) {
      merged.style = { ...(c as object), ...(p as object) }
    } else if (
      key.startsWith("on") &&
      typeof p === "function" &&
      typeof c === "function"
    ) {
      merged[key] = (...args: unknown[]) => {
        ;(c as (...a: unknown[]) => void)(...args)
        ;(p as (...a: unknown[]) => void)(...args)
      }
    } else if (p !== undefined) {
      merged[key] = p
    }
  }
  return cloneElement(child, merged)
}

export function composeEventHandlers<E>(
  theirs?: (event: E) => void,
  ours?: (event: E) => void
) {
  return (event: E) => {
    theirs?.(event)
    ours?.(event)
  }
}

export type WithAsChild = {
  asChild?: boolean
  children?: ReactNode
}

export function renderWithSlot(
  asChild: boolean | undefined,
  props: HTMLAttributes<HTMLElement> &
    WithAsChild &
    Record<string, unknown>,
  defaultTag: "div" | "button" | "span" = "div"
) {
  const { asChild: _a, children, ...rest } = props
  void _a
  if (asChild) {
    return createElement(Slot, rest as never, Children.only(children))
  }
  return createElement(defaultTag, rest as never, children)
}
