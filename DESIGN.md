# DESIGN.md — IELTS Practice Hub

Direction: **calm, focused, exam-room quiet.** Students use this for long sessions and are often anxious;
teachers read dense data. So: warm paper background, one deep teal for actions, amber only for
"look here" (highlights, flags), serif headings for warmth, a plain sans for everything you read or click.

> This direction is based on the project brief and general accessibility rules, not on real example
> sites (the UXKIN library was not connected). Swap tokens in `src/style.css` to re-theme.

## Color (light / dark) — all text ≥ 4.5:1 on its background

| Token | Light | Dark | Role |
|---|---|---|---|
| `bg` | #F7F5F0 | #121619 | Page background |
| `surface` | #FFFFFF | #1A1F23 | Cards, inputs, bars |
| `ink` | #1C2126 | #EBEDEE | Body text, headings |
| `muted` | #626B73 | #9AA3AA | Secondary text, labels |
| `line` | #E2DED5 | #2C3338 | Borders, dividers |
| `primary` | #0F5E59 | #4EC4BA | Buttons, links, answered state |
| `primary-hover` | #0B4A46 | #6ED6CD | Hover on primary |
| `primary-soft` | #E0F0EE | #16302F | Selected rows, hover tint |
| `on-primary` | #FFFFFF | #0A1C1B | Text on primary |
| `accent` | #C47D0E | #E8AA42 | Text highlights, flagged questions |
| `accent-ink` | #854D06 | #E8AA42 | Accent when used as text |
| `success` | #15803D | #4ADE80 | Correct, minimum met |
| `danger` | #B91C1C | #F87171 | Incorrect, below minimum, destructive |

Meaning is never carried by color alone: states also have a text label ("Correct", "Flagged", "Answered").

## Typography

- Headings: **Fraunces** 500/600 (display). Body and UI: **Inter** 400/500/600.
- Scale (px / line-height): 12/16 · 14/20 · 16/24 · 18/28 · 24/32 · 30/36 · 36/40.
- Body is 16px; exam text starts at 17px and the student can step 15 → 22px with A− / A+.
- Passage lines are capped at 68 characters.

## Spacing, shape, depth

- 4px base scale (Tailwind default); page padding 20–40px; card padding 16–24px; section gap 32px.
- Content max width 1152px; exam screens are full-bleed with fixed top and bottom bars.
- Radius: 8px (controls) and 12px (cards). Shadow: one soft card shadow, used only for toasts and floating toolbars.

## Components

- **Buttons:** primary (filled teal), secondary (outlined), quiet (text), danger (outlined red). Visible 2px focus ring; disabled at 50%.
- **Inputs:** 1px `line` border, teal focus ring, 16px text. Exam text areas switch off spellcheck/autocorrect.
- **Cards:** white surface, 1px border, no shadow.
- **Chips:** small pill, tinted background, used for status and skill.
- **Question navigator:** filled = answered, outlined = unanswered, amber = flagged; review mode adds green / red.
- **Navigation:** left sidebar on desktop, horizontal bar on mobile; current page marked with `aria-current`.

## Imagery and icons

No stock illustration and no emoji. Text labels carry meaning; the only graphics are the student's own data
(SVG band chart, accuracy bars) and the teacher-uploaded Task 1 charts.
