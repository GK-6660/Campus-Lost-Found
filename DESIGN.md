---
name: Campus Lost & Found
description: A warm, student-facing campus lost-and-found service.
colors:
  primary: "#B9552C"
  primary-deep: "#A94824"
  primary-soft: "#F6E4D7"
  green: "#4F7A5A"
  green-soft: "#E7EFE6"
  ink: "#2E2A26"
  muted: "#6B625A"
  surface: "#FFFDF9"
  background: "#F7F3EC"
  border: "#E9DDCF"
  border-soft: "#F0E7DB"
  error: "#B23A2E"
  warning: "#B7791F"
typography:
  display:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
    fontSize: "clamp(32px, 4.4vw, 48px)"
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: "-0.045em"
  headline:
    fontFamily: 'inherit'
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  title:
    fontFamily: 'inherit'
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: 'inherit'
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: 'inherit'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  xxl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.md}"
    padding: "10px 18px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.primary-deep}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 18px"
    height: "40px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "24px"
  input:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    height: "40px"
  tag:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-deep}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
---

# Campus Lost & Found

## Overview

This is an **Operate** surface: students come to report a lost item, publish a redacted found item, review candidates, and mark a result. The interface should disappear into the task, while still feeling like a student community rather than a cold administrative system.

The confirmed direction is a warm campus service: a cream ground, terracotta primary, a quiet green for confirmation, generous radius and whitespace, and short friendly copy. The tool structure stays conventional: clear header, scan-friendly cards, familiar forms, and one primary action per context.

Chinese is the source language. Every screen has an English counterpart through the global language switch; user-generated content (nicknames, descriptions, report reasons) stays as the user wrote it.

## Colors

- **Primary (`#B9552C`)**: primary actions, active navigation, links, focus, score emphasis. Use it for action and state, not decoration.
- **Primary soft (`#F6E4D7`)**: selected navigation, score pills, type tags, hover grounds.
- **Green (`#4F7A5A`)**: positive status and confirmation points, never a second primary.
- **Ink / muted (`#2E2A26` / `#6B625A`)**: body and secondary text. Do not use muted text on tinted surfaces without re-checking contrast.
- **Surface / background (`#FFFDF9` / `#F7F3EC`)**: warm paper. The cream ground is a deliberate, brief-pinned choice, not the default “tasteful” AI surface; keep it.
- **Border (`#E9DDCF`)**: thin structure. Cards use a soft border plus a low-offset shadow, not a colored one-sided bar.
- **Semantic states**: open is `processing` (blue), returned is `success` (green), draft/closed are neutral. Always show the status as text as well as color.
- **Error (`#B23A2E`)**: destructive actions and conflicts only, never decorative emphasis.

## Typography

One system sans carries headings, labels, data, and body; no display/body pairing. Chinese uses PingFang SC / Microsoft YaHei / Noto Sans SC fallbacks; English inherits the same stack.

- Display: 48px max, weight 700, tight tracking; balance short headings so a single punctuation mark does not orphan onto its own line.
- Page title: 28px; card title: 16px; item title: 18–20px; body 15px; labels and metadata 13px.
- Fixed rem/px scale, not fluid type, except the auth display which uses a clamp for the two-column login layout.
- Keep body prose under 65–75ch; data and tags can run denser.

## Layout

- App shell: `min(1120px, 100% - 48px)` centered; mobile gutter becomes 16px.
- Header: brand left; navigation (My items, Report lost, Report found, Admin) next; language switch, notifications, and account menu right. On mobile, the nav becomes a full-width scrollable row.
- Home: welcome hero, then a filter and a responsive card grid (`minmax(290px, 1fr)`).
- Forms: two columns on desktop (main form + 300px sticky aside for publish/status); one column under 960px, with the aside after the fields so the form comes first.
- Auth: two columns above 960px (brand story + sign-in card); stacked below.
- Use 16px card padding on mobile and 24px on desktop; keep paragraph measure readable.

## Elevation & Depth

Depth is soft and warm, never glossy. Cards use the border plus `0 12px 32px rgba(68, 50, 35, 0.10)` on interactive hover; the resting card is nearly flat. The hero uses a larger, softer shadow and a low-contrast warm gradient. No glass, heavy blur, neon halo, or hard offset shadows.

## Shapes

- Controls: 12px radius; cards: 16px; hero and auth panels: 24px; tags and score pills: full pill.
- Buttons are rounded rectangles, not circles, except icon-only header controls.
- The logo mark is a 30%-radius warm square with a white magnifier.
- Avoid clipped one-sided accent bars, nested cards, and decorative geometric masks.

## Components

- **Header**: brand (mark + name + tagline), nav links, two report buttons, language switch, bell, and a compact user chip with a dropdown for sign out.
- **Hero**: greeting, one line of explanation, a small activity note, two report actions, and an optional open-box illustration when the user has records.
- **Item card**: type tag, status tag, category title, two-line description, date and place, open action, and a matches link for lost items.
- **Form card**: a titled section with a two-column field grid; required fields are explained in the aside rather than marked with a wall of asterisks.
- **Publish aside**: one primary publish action, one secondary save action, retry/reload only when they are relevant, and a short readiness hint.
- **Campus map**: desktop uses a generated warm isometric campus image with coordinate pins (`IMAGE_MARKERS`, percentages of the image); pins carry labels, order badges, and a dashed route. Mobile uses a 2-column building tile grid instead of the image so labels stay readable. In the found form, a “Buildings / On a path” switch replaces building pins with fixed path pills (`path_*` codes) so a finder can mark a route between two buildings; the lost form never offers paths. If the image fails to load, the older SVG map is the fallback.
- **Upload zone**: a dashed warm panel with a picture icon, “click or drop”, and the accepted types and size. The redaction canvas is the only thing that uploads.
- **Match card**: score pill with the exact copy “匹配分 n/100，仅用于排序”, category/color/place/date/time tags, positive and negative reasons, claim actions, and a report link.
- **Notification popover**: title, unread dot, type tag, short body; closes on outside click.
- **Admin**: a responsive report card list with reason, report/item ids, and a takedown modal that shows item status/version and requires a 1–200 character reason.
- **States**: every data surface has loading skeletons, an empty state with illustration and next action, and an error alert; forms show field errors and a retry path.

## Do's and Don'ts

**Do**

- Keep the exact scoring copy: “匹配分 n/100，仅用于排序”. It is a product requirement, not decoration.
- Use the warm palette for action and state; let whitespace carry the calm.
- Use skeleton loaders for lists and candidates; use a spinner only inside a small job status.
- Keep the notification and candidate surfaces readable at 390px.
- Respect `prefers-reduced-motion`; the only lift is a 2px card hover on pointer devices.
- Keep Chinese and English dictionaries aligned; new UI strings go into both.

**Don't**

- Don't nest cards or build a page from identical icon + heading + text cards.
- Don't use gradient text, glass, emoji as icons, or one-sided accent bars.
- Don't use a modal for the claim decision; the two actions are inline on the candidate card.
- Don't add a second primary action next to the main one.
- Don't hide the privacy step: found-item photos are redacted in the browser before upload.
