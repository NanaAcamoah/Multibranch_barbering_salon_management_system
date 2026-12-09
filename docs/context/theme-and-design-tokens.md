# Theme and Design Tokens

Visual standards for the Multi-Branch Barbering Management System. This document is the single source of truth for visual tokens; interaction and workflow rules live in `ui-rules.md`.

## 1. Design direction

Use the [EDDGIMA Hair Studios logo](../../public/images/logo.png) as the color reference. Sampled pixels include bright red `rgb(218 23 19)`, deep red `rgb(184 19 17)`, black and white. Use the deep red for primary actions in light mode and a lighter red in dark mode. Use warm off-white with white cards in light mode and a near-black canvas with charcoal cards in dark mode. Light, Dark and System are supported theme choices.

## 2. Token implementation

Define semantic CSS custom properties in the global stylesheet. The following is a proposed Tailwind CSS v4 / shadcn-compatible starting point. Merge it with the generated shadcn configuration; do not overwrite unrelated existing tokens. If the project uses a different Tailwind version, adapt the token registration accordingly.

```css
:root {
  color-scheme: light;
  --background: rgb(248 246 245);
  --foreground: rgb(27 24 24);
  --card: rgb(255 255 255);
  --card-foreground: var(--foreground);
  --popover: var(--card);
  --popover-foreground: var(--card-foreground);
  --primary: rgb(184 19 17);
  --primary-foreground: var(--card);
  --secondary: rgb(238 232 230);
  --secondary-foreground: rgb(45 37 36);
  --muted: rgb(244 240 239);
  --muted-foreground: rgb(101 88 87);
  --accent: rgb(253 233 231);
  --accent-foreground: rgb(141 24 21);
  --destructive: rgb(135 16 42);
  --destructive-foreground: var(--card);
  --border: rgb(225 216 214);
  --input: rgb(125 113 112);
  --ring: var(--primary);
  --radius: 0.625rem;
  --sidebar: var(--card);
  --sidebar-foreground: var(--card-foreground);
  --sidebar-primary: var(--primary);
  --sidebar-primary-foreground: var(--primary-foreground);
  --sidebar-accent: var(--accent);
  --sidebar-accent-foreground: var(--accent-foreground);
  --sidebar-border: var(--border);
  --sidebar-ring: var(--ring);
  --status-success-bg: rgb(220 252 231);
  --status-success-fg: rgb(22 101 52);
  --status-warning-bg: rgb(254 243 199);
  --status-warning-fg: rgb(146 64 14);
  --status-danger-bg: rgb(253 227 234);
  --status-danger-fg: var(--destructive);
  --status-neutral-bg: var(--secondary);
  --status-neutral-fg: var(--secondary-foreground);
  --status-info-bg: rgb(219 234 254);
  --status-info-fg: rgb(30 64 175);
  --positive: var(--status-success-fg);
  --negative: var(--status-danger-fg);
  --chart-1: var(--primary);
  --chart-2: rgb(4 120 87);
  --chart-3: rgb(180 83 9);
  --chart-4: rgb(3 105 161);
  --chart-5: rgb(109 40 217);
}

.dark {
  color-scheme: dark;
  --background: rgb(22 20 20);
  --foreground: rgb(248 243 241);
  --card: rgb(35 31 31);
  --primary: rgb(255 143 135);
  --primary-foreground: rgb(54 9 8);
  --secondary: rgb(56 49 49);
  --secondary-foreground: var(--foreground);
  --muted: rgb(45 39 39);
  --muted-foreground: rgb(203 189 187);
  --accent: rgb(75 33 33);
  --accent-foreground: rgb(255 189 182);
  --destructive: rgb(255 169 191);
  --destructive-foreground: rgb(60 10 26);
  --border: rgb(63 54 54);
  --input: rgb(144 129 128);
  --status-success-bg: rgb(20 83 45);
  --status-success-fg: rgb(187 247 208);
  --status-warning-bg: rgb(120 53 15);
  --status-warning-fg: rgb(253 230 138);
  --status-danger-bg: rgb(88 24 44);
  --status-info-bg: rgb(30 58 138);
  --status-info-fg: rgb(191 219 254);
  --chart-2: rgb(110 231 183);
  --chart-3: rgb(251 191 36);
  --chart-4: rgb(125 211 252);
  --chart-5: rgb(196 181 253);
}
```

Keep the generated shadcn `@theme inline` mappings for standard tokens. Add mappings for custom semantic tokens, for example:

```css
@theme inline {
  --color-status-success-bg: var(--status-success-bg);
  --color-status-success-fg: var(--status-success-fg);
  --color-status-warning-bg: var(--status-warning-bg);
  --color-status-warning-fg: var(--status-warning-fg);
  --color-status-danger-bg: var(--status-danger-bg);
  --color-status-danger-fg: var(--status-danger-fg);
  --color-status-neutral-bg: var(--status-neutral-bg);
  --color-status-neutral-fg: var(--status-neutral-fg);
  --color-status-info-bg: var(--status-info-bg);
  --color-status-info-fg: var(--status-info-fg);
  --color-positive: var(--positive);
  --color-negative: var(--negative);
  --color-destructive-foreground: var(--destructive-foreground);
}
```

Use semantic utilities such as `bg-background`, `text-foreground`, `bg-card`, `border-border`, `text-muted-foreground`, `bg-primary` and `text-primary-foreground`. Do not hardcode palette values or raw Tailwind color classes in feature components. Use `text-positive` and `text-negative` for meaningful financial indicators, not generic decoration.

## 3. Theme behavior

Use a class-based theme provider, such as next-themes, if approved. Support Light, Dark and System, persist preference, and default to System. Apply `.dark` to the root HTML element so shared token aliases resolve against the active palette. Ensure the Tailwind dark variant matches that class. Avoid hydration mismatches and theme flashes; render theme-dependent controls safely after mounting. Style Clerk screens consistently.

## 4. Typography

Inter is the primary font. Load the bundled Inter 4.1 variable web font through `next/font/local` in the root layout. The font and its SIL Open Font License are stored in `src/app/fonts/`.

```tsx
import localFont from "next/font/local";

const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});
```

Apply `inter.variable` to the root HTML element and map `--font-sans: var(--font-inter)` in the Tailwind theme. Use `font-sans` on the body. Avoid a second decorative font.

| Element         | Classes                                     |
| --------------- | ------------------------------------------- |
| Page title      | `text-2xl font-semibold tracking-tight`     |
| Section title   | `text-lg font-semibold`                     |
| Card title      | `text-sm font-medium`                       |
| Statistic value | `text-2xl font-semibold tabular-nums`       |
| Body            | `text-sm font-normal`                       |
| Supporting text | `text-sm text-muted-foreground`             |
| Caption         | `text-xs text-muted-foreground`             |
| Form label      | `text-sm font-medium`                       |
| Table header    | `text-xs font-medium text-muted-foreground` |

Use sentence case, readable line height, tabular numerals for money and counts, and right-aligned numeric columns. Avoid tiny text for important information.

## 5. Spacing and sizing

Use the standard 4px Tailwind spacing scale.

| Context                 | Utility                    |
| ----------------------- | -------------------------- |
| Inline items            | `gap-2`                    |
| Related controls        | `gap-3`                    |
| Forms                   | `gap-4`                    |
| Dashboard grids         | `gap-4` or `gap-6`         |
| Page sections           | `space-y-6`                |
| Page padding            | `p-4 md:p-6`               |
| Card padding            | `p-4 md:p-6`               |
| Primary mobile controls | `min-h-11` where practical |

Use the default Tailwind breakpoints (640, 768, 1024, 1280, 1536px) unless the architecture specifies otherwise. Avoid arbitrary values without a documented reason.

## 6. Surfaces, borders and radius

Use the shadcn radius scale derived from `--radius` (base 10px). Prefer `rounded-lg` for cards, `rounded-md` for controls, and `rounded-full` for avatars and status badges. Use `bg-card text-card-foreground border border-border` for dashboard cards, statistics and form panels. Use `bg-muted` for inset groups and `bg-accent text-accent-foreground` for selected navigation or a small card icon. Keep supporting text on neutral surfaces. Avoid decorative gradients and heavy shadows. A subtle overlay shadow is acceptable for floating menus and dialogs when needed to distinguish layers. Use `border-input` where the boundary identifies a control. Use a visible `ring-ring` focus indicator with a gap where the control fill and ring share a color.

## 7. Status system

Use five semantic buckets. Do not introduce per-state colors.

| Bucket  | Transaction        | Worker             | Branch             |
| ------- | ------------------ | ------------------ | ------------------ |
| Success | Approved           | Active             | Active             |
| Warning | Pending            | Pending, Suspended | -                  |
| Danger  | Rejected           | Rejected           | -                  |
| Neutral | Voided             | Inactive           | Inactive           |
| Info    | Informational only | Informational only | Informational only |

Badge base: `rounded-full px-2.5 py-0.5 text-xs font-medium`. Use a static class mapping, not dynamically assembled Tailwind class names.

```ts
const statusStyles = {
  success: "bg-status-success-bg text-status-success-fg",
  warning: "bg-status-warning-bg text-status-warning-fg",
  danger: "bg-status-danger-bg text-status-danger-fg",
  neutral: "bg-status-neutral-bg text-status-neutral-fg",
  info: "bg-status-info-bg text-status-info-fg",
} as const;
```

Always show the actual status label. Unknown states must not be silently presented as approved or active. Use a neutral fallback with a safe label and investigate unexpected values.

## 8. Chart and financial colors

Use `--chart-1` through `--chart-5` in stable series order. Keep series colors consistent across related charts. For more than five series, add accessible labels or patterns and extend the palette centrally. Use positive/negative tokens only when the business meaning warrants them; an increase in expenses is not automatically favorable. Never use status colors as arbitrary chart categories. Provide legends, labels and non-color distinctions.

## 9. Icons and imagery

Use Lucide React with consistent default stroke widths. Sidebar and header icons: `size-5`; buttons and row actions: `size-4`; statistic icons: `size-5`; empty-state icons: `size-10`. Use muted foreground for supporting icons. Preserve the proportions and opaque white background of the supplied logo in both themes. Avoid decorative photos in operational dashboards.

## 10. Motion

Use short functional transitions (150-200ms) for controls, navigation and overlays. Respect reduced-motion preferences. Avoid animated financial counters, page entrance effects and decorative motion that delays work.

## 11. Accessibility and verification

Target WCAG AA: at least 4.5:1 for normal text, 3:1 for large text and applicable non-text control boundaries. The documented primary button pair measures 6.69:1 in light mode and 7.95:1 in dark mode. Check actual rendered combinations in both themes, including hover, focus, disabled, validation, badges, charts and Clerk components. Do not rely solely on color. Verify the rendered UI once the tokens are implemented.

## 12. Governance

Change tokens centrally rather than overriding individual pages. Document new semantic tokens and their purpose here. Keep `ui-rules.md` focused on interaction and implementation. Do not introduce a new brand palette, font, theme library or visual dependency without review. Light and dark mode support and Inter are approved requirements. The choice of theme provider remains open.
