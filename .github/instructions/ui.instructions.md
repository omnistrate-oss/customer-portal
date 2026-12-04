---
applyTo: "app/**/*.tsx,src/**/*.tsx,src/**/*.jsx,components/**/*.tsx"
---

# UI review checklist

Lint already rejects raw MUI where a wrapper exists, raw `button`, `select`, `input`, `textarea` and `table`, hex colors, CSS modules, `Text` font overrides, `react-icons` and leaked `&&` renders. Flag what lint can't see, and name the shared component to use by its path.

## White-label

- Flag "Omnistrate", "SaaS Builder" or any vendor name in customer-facing text, titles, alt text or error messages. The provider's name, logo and support email come from `useProviderOrgDetails()` in `src/providers/ProviderOrgDetailsProvider.tsx`.
- Flag brand or accent colors that lint misses: `rgb()`/`rgba()` values (Tailwind arbitrary values such as `bg-[rgb(...)]` included), named colors, Tailwind color steps that `tailwind.config.js` doesn't define, or literal colors passed to third-party widgets. The brand color is `theme.palette.primary`; other colors come from `src/themeConfig.ts`.
- Flag hard-coded support addresses or external links; use the provider's details and `getSafeExternalURL`.

## Hand-rolled shared components

- Flag tables, pagination or row actions built by hand instead of `DataTable` (`src/components/DataTable/DataTable`). New code doesn't use MUI `DataGrid`.
- Flag dialogs built on MUI `Dialog` instead of `TextConfirmationDialog` or `ConfirmationDialog`; destructive actions use type-to-confirm.
- Flag custom side panels instead of `FullScreenDrawer` (`app/(dashboard)/components/FullScreenDrawer/`).
- Flag status pills colored by hand instead of `StatusChip`, and custom spinners instead of `LoadingSpinner` or the `CircularProgress` wrapper.
- Flag text, cards, banners or headers built from `Box` with font sizes, borders and shadows instead of `Text`, `PageTitle` and the shared cards.
- Flag a local copy of a shared component with small changes. Ask for a prop on the shared one instead.

## Behavior and accessibility

- Flag actions hidden from a role instead of disabled with a `disabledMessage` that says why.
- Flag icon-only buttons without `aria-label`, and clickable `Box` or `span` elements instead of `Button` or links.
- Flag drawer and dialog forms where the whole panel scrolls instead of only the content between a fixed header and footer.
- Flag hardcoded ids in hand-written SVG `<defs>` (they need `useId()`).

## Design and reference fidelity

When a prototype, Figma design or screenshot is supplied, flag unapproved changes to exact copy, element order, typography role, container boundaries, controls, helper text, warnings, chips, fields or sections. Check that conditional elements use the specified trigger rather than appearing from an unrelated initial, missing or read-only state. Shared-component defaults do not justify a visible mismatch; the implementation must configure or compose existing wrappers to match the accepted reference. Require comparable browser screenshots and call out both missing elements and elements that should be absent.

## Icons and assets

- Flag new icon components or inline `<svg>` icons in route folders, and UI icons added to `public/`. For now, new icons are components in `src/components/Icons/` (`.agents/skills/icons/SKILL.md`), not additions to `src/icons/`.

## Pull request

- Flag visible UI changes without before/after screenshots.
