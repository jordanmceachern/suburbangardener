---
name: site-markup-styling
description: "Use by default when creating or editing React markup, TSX pages, components, layouts, or Tailwind styling in this workspace. Follow established site styling, theming, spacing, typography, responsive, card, and button patterns."
user-invocable: true
---

# Site Markup Styling

## When to Use

Use this skill for any new or changed UI markup in this workspace, including pages, components, cards, forms, controls, and buttons. This is the default approach unless the user explicitly requests a different design system.

## Procedure

1. Preserve existing visual styles by default. Never replace classes, markup structure, spacing, colors, typography, or containers unless the user explicitly asks for a visual change.
2. For content-only requests, change only the requested text, links, visibility, or behavior and retain all existing presentation.
3. Inspect a nearby component and its exported style definition in `src/lib/tailwind.ts` before writing markup.
4. Treat `Greeting`, `CustomBuildSection`, and other home-page components as a baseline only when a new UI or explicitly requested restyle needs design guidance:
   - `bg-background-light` and `dark:bg-background-dark` page backgrounds
   - centered, max-width content shells
   - rounded, bordered section containers
   - primary, tertiary, and secondary site colors
   - responsive `sm:` typography and stacked-to-row layouts
   - `text-foreground-light` / `text-foreground-dark` body text
5. For button work, always import and reuse `buttonStyles` or a shared style object derived from `buttonStyles` (`primary`, `secondary`, `tertiary`, `danger`). Do not invent one-off button palettes in globals or component-local utility strings. Reuse `buttonStyles`, `cn`, and existing style objects before creating new utility strings.
6. Keep presentation in the form already established by the file. Do not migrate existing global classes into a new style object unless the user requests a refactor.
7. Put genuinely new page-level spacing and layout in an existing style system rather than mixing site styling with globals unless a state or browser-specific behavior requires CSS.
8. Match light and dark variants together. Every new colored surface, border, and text color must have an intentional dark-mode counterpart.
9. Use semantic elements, accessible names, visible focus behavior, and responsive mobile-first layouts.
10. After editing, check diagnostics and relevant tests. Update snapshots only when the intended DOM changed.

## Review Checklist

- The markup visually belongs to the same site as the Greeting and home sections.
- Reusable colors, typography, spacing, and buttons come from the established style system.
- The page remains readable and balanced in both light and dark mode.
- Mobile layouts stack cleanly and desktop layouts use the established responsive breakpoints.
- No unrelated global CSS is added for a concern that can be represented in `src/lib/tailwind.ts`.
