# BandPilot IELTS CDI — Neumorphism Day 08 Design System

## 1. Design Philosophy ("Soft Light x Shadow x Depth")
- **Tactile Monochromatic Surfaces:** Components extrude from or recess into the same cool off-white canvas (`#e6ebf0`) using dual opposite light (`#ffffff`, top-left) and cool slate shadow (`#c4ccd4`, bottom-right).
- **BandPilot Accent Discipline:** Keep 90% of the UI calm, low-noise, and monochromatic. Reserve **Gradient Lime Green** (`#84cc16` -> `#22c55e`) strictly for active states, primary CTAs, progress bars, target band rings, and lexical match highlights.
- **Role Distinction Without Visual Noise:** Use subtle top-bar workspace pills and micro-accents to differentiate:
  - **Candidate Hub (`/student`)**: Gradient Lime Green (`#84cc16` -> `#22c55e`)
  - **Tutor Studio (`/teacher`)**: Emerald Teal (`#0d9488`)
  - **Command Center (`/admin`)**: Deep Slate Indigo (`#4f46e5`)
- **Accessibility & CDI Exam Compliance:** Support 3 global themes via `data-theme`:
  1. `light` (Default Neumorphism Day 08 cool clay `#e6ebf0`)
  2. `dark` (Low-glare Charcoal Neumorphism `#151b23` with `#1e2631` light / `#0c1015` dark shadows)
  3. `contrast` (Official CDI High-Contrast `#000000` canvas, `#ffff00` text, sharp `1px` borders — shadows disabled for clinical clarity)

## 2. Typography Hierarchy
- **Display Condensed (`Oswald`, 600–700, uppercase):** Hero headers, Band score displays, Day/Streak counters, manifesto blocks.
- **UI & Long-Form Reading (`Inter`, 400–700):** Minimum `16px` on dashboards; **`18px` default (scalable 16px–24px)** inside Daily Drills, Reading Passages, and CDI Exam workspaces.
- **Data & Timers (`JetBrains Mono`, 500–700):** Exam countdown timers, half-band scores (`7.5`), question indices (`Q1–Q40`), word counts.

## 3. Core Elevation Tokens
| Token Class | Visual Behavior | Use Cases |
| :--- | :--- | :--- |
| `.neu-raised` | Extruded card (`9px 9px 18px` dark / `-9px -9px 18px` light) | Bento dashboard cards, weather/streak widgets, modal shells |
| `.neu-raised-sm` | Tactile interactive surface (`5px` offset) | Buttons, icon tiles, circular badges, filter pills |
| `.neu-pressed` | Recessed active state (`inset 4px 4px 8px`) | Active nav tabs, toggled play button, selected status pill |
| `.neu-inset` | Deep carved well (`inset 5px 5px 10px`) | Toggle tracks, text inputs, textareas, audio progress wells |
| `.neu-dial-ring` | Concave ring + raised rotating knob | Target Band Dial, daily completion gauges |
| `.neu-lime-pill` | `linear-gradient(135deg, #84cc16, #22c55e)` + soft glow | Primary actions, "Submit Daily Report", active progress fill |

## 4. Responsive Architecture (PC + Mobile)
- **Desktop (`>= 1024px`):** Fixed `260px` left neumorphic sidebar with Role Switcher pill + top utility bar (logo, theme switcher, font scaler) + 12-column Bento grid (`max-w-[1380px]`).
- **Tablet (`768px–1023px`):** Collapsible sidebar drawer + 2-column Bento grid.
- **Mobile (`< 768px`, tested at `390x844`):** Single-column stacked cards (`gap-4`, `p-4`), compact sticky top header, and a fixed neumorphic **Bottom Navigation Dock** (`pb-safe`) with zero horizontal overflow (`overflow-x-hidden`).
