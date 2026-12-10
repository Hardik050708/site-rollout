# Site Rollout

Site Rollout is a working prototype for multi-site retail fit-outs. Demo mode includes three projects and supports offline access after the first successful load of the production build.

```sh
npm ci
npm run dev
```

Open the Vite URL. Use the site selector to move between projects. Control Tower lists portfolio health and readiness. BOQ & Variations includes a sample workbook, a mapping and validation step, and a WhatsApp status summary. Site Survey, Daily Reports, and Floor Plan & Snags accept evidence photos. Procurement creates draft purchase requests from BOQ lines.

Run `npm run build` to produce the static `dist` folder. Set the GitHub Pages source to GitHub Actions and run the supplied workflow from the Actions tab. The [ERPNext and hosting guide](docs/ERPNEXT_AND_HOSTING.md) covers live Settings, custom DocTypes, the Cloudflare Worker, and the optional Supabase schema.

The three demo photos in `src/assets/demo/` were generated with the built-in image tool and exported as 1280-pixel JPEGs. The prompts used were as follows.

- `counter-before.jpg` — Photorealistic natural site inspection photo from a smartphone, landscape 3:2. Empty Indian premium retail apparel unit mid fit-out. Camera at eye level aimed at the back right wall and slatted oak cash counter. Pale concrete floor, navy blue painted accent wall, exposed black ceiling duct with thin white track lights, mall storefront glass at right. One rectangular black outlet faceplate on near end of counter has a visible 3 mm edge gap. Fine construction dust and a folded drop cloth by wall. Documentary, natural colors, no people, no signage or text. Suitable as sample construction snag before evidence.
- `counter-after.jpg` — Photorealistic natural site inspection photo from a smartphone, landscape 3:2. Same plausible fit-out typology of a premium Indian apparel unit ready to hand over. Camera at eye level aimed at back right wall and slatted oak cash counter. Pale concrete floor, navy blue painted accent wall, exposed black ceiling duct with thin white track lights, mall storefront glass at right. Rectangular black outlet faceplate on near end of oak counter is flush and cleanly installed. Clean floor. Documentary, natural colors, no people, no signage or text. Suitable as sample after closure evidence.
- `duct-delivery.jpg` — Photorealistic natural construction daily progress smartphone report, landscape 3:2. Mall retail fit-out under construction in Mumbai, unfinished commercial interior, metal studs, low stacks of rectangular HVAC duct sections and cartons staged on a strapped pallet, partly complete gypsum ceiling and daylight filtering through mall glass. Documentary, detailed and credible, no people, no signage or text.
