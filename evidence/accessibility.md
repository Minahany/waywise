# Screen reader and keyboard pass

Run against the live site, https://minahany.github.io/waywise/, on 24 December 2026.

## Method

Chromium's accessibility tree was read from the live page. That tree is what a screen reader consumes, so it shows the names, roles and grouping a screen reader would announce. Keyboard behaviour was tested with real Tab and Enter key presses in the same browser, not with simulated events. Colours were read from the computed styles and turned into contrast ratios.

Not tested here: an actual screen reader (NVDA, JAWS, VoiceOver), and a phone. Those are the honest gaps in this pass.

## What the page announces

- Landmarks: a banner, one main region (a named tabpanel), the bottom navigation, a quick links navigation, and a content footer. One `h1` ("Where do you want to go?"), then `h2` for each section.
- The first thing in the tab order is "Skip to main content", and it moves focus to `main`.
- Every form control has a name. The two street pickers are comboboxes named "Start point" and "End point". Each need is a radio whose name is the label plus its full sentence, so a screen reader reads "Wheelchair user. I need a route with no stairs, a gentle slope and a smooth surface." The question field is a textbox named "Your question about this route".
- The route is also in text: a definition list of why this route, distance and time, plus "Details and steps".
- The map is a named group: "Demo map of Downtown Berkeley. You can skip it and use the lists instead." Zoom, reset and the map key are named buttons. The two street pickers are the non-visual way to choose a route.
- No button is missing an accessible name, no image is missing `alt`, and the icons sampled carry `aria-hidden`.
- Arabic: the document switches to `lang="ar" dir="rtl"`, the title changes, and the guide card flips to right-to-left.

## Keyboard

- The guide is a real form, so Enter in the question field submits it. Typed "are there stairs on this route", pressed Enter, and the answer appeared.
- The answer is announced, not just drawn: the text lands in a `role="status"` `aria-live="polite"` region. After that Enter the region read: "No stairs on this route in the available data (12 segments). Stairs are what blocks a wheelchair or a stroller, so their absence is not the whole answer."
- Fourteen consecutive Tab presses from the question field walked: Ask by voice, Ask, Explain more, Listen to the answer, Listen to the steps, Share route, the four bottom navigation buttons, the skip link, the home link, and the Route tab. No focus trap, and every stop had a visible 3 px outline.

## Contrast

Measured on the guide card in the day theme, against the surface behind the text:

| Element | Ratio |
| --- | --- |
| Body text and headings | 18.72:1 |
| Ready-made question buttons | 16.98:1 |
| The small line above the heading | 6.29:1 |

All above the 4.5:1 minimum for normal text.

## Fixed in this pass

The ready-made questions were in Egyptian colloquial ("فيه سلالم؟", "السطح إيه؟") while the rest of the Arabic interface is Modern Standard. They were reworded to match: "هل به سلالم؟", "ما نوع السطح؟", "ماذا عن الميل؟", "ما المعلومات غير المعروفة؟", "لماذا اختير هذا الطريق؟", "ما الفرق عن الأسرع؟", "كم المسافة والوقت؟", "هل الشوارع مضاءة؟". The free-form engine also now accepts يصلح and تصلح alongside ينفع, so a visitor who types the formal verb still gets an answer.

## Still open

- The map drawing itself cannot be explored by a screen reader beyond its group name; the route list and the two pickers are the alternative, and they cover the same choice.
- Voice input depends on the browser's speech recognition, which was not exercised in this pass.
