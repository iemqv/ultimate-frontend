---
name: ultimate-frontend
description: Design, build, refine or critique a web frontend. Use for creative sites and portfolios, landing pages, product screens and dashboards, reading interfaces, building to an approved mockup, UI copy, layout and visual fixes, keyboard and gesture interaction, motion, RTL layouts, and design reviews.
---

# Ultimate Frontend

Use this as the single entry point. Read the brief, project instructions, design docs, tokens, components, content, and known decisions for the affected surface. Identify the visitor, useful outcome, and what must stay. The brief, existing design system, approved comp, truthful content, and accessibility requirements govern; generic visual advice, including every reference below, does not override them. If authoritative sources conflict in a way that changes the result, identify the conflict before implementing. Don't copy project tokens or facts into a second source of truth.

## Choose one route

Take the first row that matches:

| Route | What to do |
| --- | --- |
| **Critique** | Review only. Reproduce the affected state and width when possible. Use [Signs](references/signs.md) and relevant [Interaction](references/interaction.md) guidance. Against an approved comp, compare region by region as in [Build the frame](references/build-the-frame.md#with-an-approved-comp). Report the evidence, visitor impact, and specific remedy; don't edit the project or record a decision. |
| **Refine** | Reproduce the defect and fix it locally. Preserve surrounding choices and any supplied comp. Use [Signs](references/signs.md) or [Interaction](references/interaction.md) as relevant. Compare before and after in the same state and width; don't turn the fix into a redesign. |
| **Build to an approved comp** | Treat the supplied composition as the reference, not an inspiration board. Follow [Build the frame](references/build-the-frame.md#with-an-approved-comp). Match declared regions at the corresponding state and width; don't audition another identity. |
| **Creative build or redesign** | The surface exists to be experienced: a portfolio, exhibition, story, place or brand. Follow [Creative build](references/creative-build.md). A direction study is required; a second rendered comp is not. |
| **Product or reading build or redesign** | The surface exists to get a task done or to read. Follow [Composition](references/composition.md): organize real data or prose around the work and give the visitor the deciding fact or working control at the point of need. Don't apply the creative route's tile or copy constraints here. |

When a brief mixes both, choose by what the visitor came to do on this surface, and say which route you chose.

## Methods

The engine's plan names these methods; they are lenses inside the route, not separate skills:

- **Impeccable:** the surface job and the preserve/build boundary; fidelity to an approved frame.
- **Frontend Design:** a distinctive spatial or typographic choice derived from the subject, not from a preset look.
- **Taste:** a medium that lets the visitor use the real material.
- **Awwwards:** each creative scene changes what the visitor sees, knows, or can do. A state change can be the next scene; scroll effects aren't required.
- **Apple Design:** feedback matched to input; release, interruption, recovery, keyboard parity and reduced motion. See [Interaction](references/interaction.md).
- **Unslop:** remove observable copy and hierarchy defects with [Signs](references/signs.md). For right-to-left screens read [RTL](references/rtl.md) before setting alignment and direction.

## Reading the Signs and RTL catalogs

Both catalogs are included unchanged from upstream. Read them with these rules:

- Scan every group for cues, then fix only what is a defect for this surface in context. A sign the brief, design system, approved comp or chosen creative direction uses on purpose stays: a heavy display face, an italic with a real distinction, uppercase in a brand, a meaningful gradient or a purposeful scroll sequence.
- The suggested fixes are defaults for product UI. Prefer the project's own scale, type roles and motion tokens; the 4px scale, weights 400–500 and mono labels apply only when the project defines nothing.
- Regular grids that serve a real comparison stay regular, whatever a sign about equal cards says.
- Replace fake-looking data with real data or a clearly representative fixture. Never invent commercial facts, metrics, testimonials or endorsements to make a screen look plausible.
- "The passes" and "the Layout pass" mean the groups in `signs.md`. In RTL screens, `rtl.md` wins over `signs.md` where they differ. For gesture settling, [Interaction](references/interaction.md) wins over the catalog's motion fixes.

## Verify

If a `uf` executable is available (`UF_BIN` or `uf` on `PATH`), read [Engine workflow](references/engine-workflow.md) and use it to plan and verify. Otherwise skip it; don't install anything.

Use the [finish check](references/finish-check.md) on every route. Inspect the actual frames and exercise the visitor's task where a browser is available. If it isn't, say which frames, states, and behaviors remain unobserved. Never invent commercial facts, endorsements, addresses, or a successful transaction to complete a layout.

Credits and changes: `ATTRIBUTION.md` in the distribution. The included visual diagnostics and RTL catalog are by [Damir Sokolovsky](https://github.com/heydamir/unslop), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
