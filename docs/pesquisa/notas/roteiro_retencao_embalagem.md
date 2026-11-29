# Roteiro, retenção, embalagem (título/thumbnail/CTR) e algoritmo em canais dark/faceless (2025-2026)

Source quality note: Many of the "how-to" sources below are blogs from vendors that sell faceless/AI video tools (freecontent.com.br, virvid.ai, fluxnote.io, videoileo.com, channel.farm, vidrush.ai, agenciaroque.com.br, maestroprompts). They are useful as evidence of *what the guru/tool ecosystem teaches*, but their numbers are often secondhand and should not be read as independent measurement. Official YouTube sources (Help Center, Todd Beaupré/Rene Ritchie interviews) are flagged as such. Research date: 2026-11-28.

## 1. Script structures, formulas and AI prompt templates

### Takeaway
BR and global teaching converge on one template: a hook in the first 3-10 s (no greeting), an explicit "promise", body split into blocks joined by open loops/re-hooks, a direct payoff, and a very short CTA (or a teaser for the next video). AI prompting is done in chained steps (outline -> expand -> narration version -> image prompts -> titles -> CTA), with length controlled by lines or words (~150 words/min in PT-BR).

### Cited Findings
**Brazilian templates**
- Free Content's "modelo pronto" for canal dark: (1) Gancho in the first 3 seconds with the strongest fact, an annoying question or a statement that seems wrong, which "creates the debt the rest of the video pays"; (2) Promessa: one sentence saying what the viewer gains by staying to the end; (3) Blocos, each with its own fact or twist, separated by open loops (example: "mas o que ninguém conta é o que aconteceu no vestiário"); (4) Payoff delivered directly; (5) Fecho: one strong sentence. It warns that 20 seconds of "comenta, se inscreve, ativa o sininho" drops end retention, and suggests a teaser for the next video instead — [Free Content, roteiro canal dark](https://freecontent.com.br/roteiro-canal-dark)
- Same source gives length budgets at ~150 words/min (140-170) in PT-BR narration. Short of 60 s / ~150 words: hook 3 s/~8 words, promise 4 s/~10 words, 3 blocks of 15 s/~35 words each, payoff 6 s/~15 words, close 2 s/~6 words. Long video of 8 min / ~1,200 words: hook 10 s/~25 words, promise 15 s/~40 words, 6 blocks of 60-70 s/~160 words each, payoff 40 s/~100 words, close 10 s/~25 words — [Free Content](https://freecontent.com.br/roteiro-canal-dark)
- Style rules from the same source: no greeting ("oi, pessoal", "neste vídeo você vai ver"), do not open with "você sabia que", short sentences (AI narration sounds unnatural in long ones), present tense for urgency ("ele recusa", not "ele recusou"), one number or proper name per block, no hype adjectives ("incrível", "chocante") — [Free Content](https://freecontent.com.br/roteiro-canal-dark)
- Its AI prompt: "gancho de uma frase com o fato mais surpreendente; promessa; três blocos com um fato ou nome próprio cada, separados por loop aberto; payoff direto; fecho de uma frase; total de 150 palavras; frases curtas no presente; sem saudação e sem pedir inscrição." — [Free Content](https://freecontent.com.br/roteiro-canal-dark)
- A 10-prompt ChatGPT chain for a "canal dark de oração" (June 2025). It starts with a Custom Instructions persona: "Responda como um roteirista profissional especializado em vídeos para canal dark de oração... foco total em gerar alta retenção... conteúdo narrativo, impactante e fiel ao estilo dark". Then: Prompt 1 is a ~15-line script with a "gancho impactante, que gere curiosidade". Prompt 2 expands it to ~30 lines ("tom narrativo sombrio e reflexivo... sem títulos, texto contínuo"). Prompt 3 makes 60 lines in 4 paragraphs of 15, the last a "conclusão reflexiva com lições espirituais". Prompt 4 is the voice-over version ("frases curtas, pausas dramáticas, tensão crescente"). Prompt 5 asks for 20 image prompts per paragraph (80 total) ending in "realista, cinematic, 4k". Prompt 6 is soundtrack, Prompt 7 an "emotional CTA" in spiritual language, Prompt 8 is 5 titles plus a description with hashtags, Prompt 9 lists 5 "gatilhos de retenção" (provocative questions, rising suspense, promises of revelation, emotional tension, dramatic pauses), and Prompt 10 compiles everything. Stated arc: gancho -> contextualização -> escalada emocional -> clímax -> CTA — [Criador Inteligente, 2025-06-24](https://criadorinteligente.com.br/crie-roteiros-magneticos-para-canal-dark-de-oracao-use-e-cresca-rapido/)
- "Canais dark híbridos" manuals sold or shared on Scribd teach opening with an "gancho emocional ou quebra de expectativa: comece com um diálogo ou situação que pareça simples, mas que revele uma surpresa", and a workflow of analyzing a competitor channel, transcribing its videos, then defining themes (i.e., reverse-engineering/"clonar") — [Scribd, Metodologia dos Canais Dark Híbridos](https://pt.scribd.com/document/938796178/32-Clonei-Um-Canal-Dark-Hibrido-Milionario-Em-30-Minutos); [Scribd, Manual Produção Canal Dark Híbrido](https://pt.scribd.com/document/948933207/ManualProducaoCanalDarkHibrido)
- Maestro Prompts sells a "3 prompts" framework covering the three pillars "Clique (Título), Retenção (Roteiro) e Identidade (Visual)" — [Maestro Prompts Substack](https://maestroprompts.substack.com/p/crie-um-canal-dark-no-youtube-e-monetize); [blog](https://blog.maestroprompts.com/crie-um-canal-dark-no-youtube-com-3-prompts-que-o-algoritmo-ama/)
- Typical Threads prompt for ideation: "Aja como um estrategista de conteúdo do YouTube com experiência em crescimento de canais sem rosto. Sugira 10 tópicos de vídeo para..." — [Threads @felipeensina](https://www.threads.com/@felipeensina/post/DE3uhwHMDCZ)
- BR YouTube tutorials pitch "engenharia reversa de vídeos virais" and "ganchos psicológicos" with ChatGPT — [YouTube: Como Criar Roteiro para Canal Dark com IA](https://www.youtube.com/watch?v=sHj9fDDIoMg)
- Long-form story/sleep formats: one Scribd manual for a "Terror Cartoon 2D" dark channel specifies "mais de 50 mil caracteres para histórias individuais (com duração superior a 1 hora)" — [Scribd, Canal Dark Terror Cartoon 2D](https://pt.scribd.com/document/995713663/Canal-Dark-Terror-Cartoon-2D). A BR channel "Historias Longas Para Dormir" advertises "relatos longos de 60 minutos projetados para manter seu descanso ininterrupto" — [YouTube channel about page](https://m.youtube.com/channel/UCjj6RwQ_I2UG6LwzrPwjFww/about). A BR music dark-channel guide argues that a listener who sleeps through a 1-hour playlist "entrega 10x mais watch time" — [Agência Roque](https://www.agenciaroque.com.br/blog/canal-dark-de-musica-como-criar-faturar-dolar-2026)

**Global frameworks**
- Jakeschincariol/youtube-agent-skill (Claude skill pack, committed Sep 16 2026) lists 21 hook formulas in `hooks.json`: The Statistic, Someone Else's Result, The Mistake, Contrarian Flip, The Reveal, The Superlative, The Clock ("by the end of this video"), I Tried It, The Question (the exact search query), Before and After, The Teardown, The Stack, The Warning, The List, The Receipt, The Insider, The Impossible Claim, The Comparison, The Origin, The Deadline, and The Direct Address ("name the exact viewer in the first six words"). Each formula has regex matchers for scoring — [hooks.json](https://raw.githubusercontent.com/Jakeschincariol/youtube-agent-skill/main/skills/yt-script/hooks.json)
- The skill's yt-script workflow: write FIVE hooks against the 21 formulas, score them with `hookscore.py` (a "5-property hook panel"), keep the top two and "never hand over one hook". The pack also has tools for title+thumbnail linting (`title.py`), retention CSV analysis (`retention.py`, "where they left, and why"), chapters, dead-air edit lists, and outlier detection "by own-channel multiple" (`swipe.py`) — [yt-script SKILL.md](https://github.com/Jakeschincariol/youtube-agent-skill/blob/main/skills/yt-script/SKILL.md); [repo README](https://github.com/jakeschincariol/youtube-agent-skill)
- Re-hook cadence varies by source. Lens POV, as cited by Hooked, says re-hooks or pattern interrupts every 60-90 s with a hard hook in the first 5-30 s — [Hooked](https://www.hooked.so/blog/script-for-youtube-video). Sumera's 5-part script and MySocial's "Hook -> Hold -> Payoff" also say 60-90 s — [Sumera](https://sumera.io/blog/how-to-write-youtube-script-keeps-viewers-watching); [MySocial](https://mysocial.io/blog/make-youtube-script/). A Facebook "7-step formula" says every 20-30 s — [Karx Grow](https://www.facebook.com/61579765956370/videos/the-only-scripting-format-you-need-for-high-retention-7-step-formula-ever-wonder/1420894913492886/)
- Paddy Galloway (strategist for MrBeast-tier channels): "there's 3 main sources of ideas, internal ideas, external ideas, and then packaging" — [Creator Science podcast](https://creatorscience.com/podcast/paddy-galloway-2/). In Colin & Samir's summary, he says YouTube is "less about production and more about clarity, curiosity, and repeatable formats. Spend more time on ideation & packaging" — [Colin & Samir](https://www.colinandsamir.com/resources/the-new-rules-of-youtube-from-paddy-galloway) (only the snippet was retrievable; the page body did not load)
- Mid-roll ads are only available on monetized videos of 8+ minutes, which is the basis of the "8+ min" length target — [Channel Farm citing YouTube Help 6175006](https://channel.farm/blog/youtube-shorts-vs-long-form-revenue-rpm-data)
- Faceless benchmark channels (e.g., Aperture) run 15-25 minutes; "the longer format works because the writing earns the watch time" — [faceless.my](https://faceless.my/youtube/top-faceless-youtube-channels/)

### Inferences
- The BR "dark" playbook is mostly a translated, simplified version of the global hook/promise/open-loop model. The BR-specific twist is the multi-step ChatGPT chain that also outputs image prompts and the CTA, so one script session produces the whole production kit.
- Length targets follow monetization mechanics (8 min for mid-rolls) and watch-time maximization (60+ min for sleep, prayer and story formats) more than narrative need.

### Gaps
- I found no named BR guru "framework" with a proprietary name comparable to global ones. BR courses (e.g., Dólar Dark, Marcos Castro) are visible only through promo snippets; I did not read their course scripts.
- I did not retrieve Creator Hooks or Film Booth material directly.

## 2. Retention benchmarks and reading retention graphs

### Takeaway
The numbers creators cite cluster around a ~24% platform average, 40-60% AVD as "excellent", and 50%+ as the long-form target. Most figures trace back to a single vendor study (Retention Rabbit 2025) whose original page now 404s, so treat them as folklore-grade.

### Cited Findings
- "Retention Rabbit 2025 benchmark", per secondhand citations: average YouTube retention is 23.7% across 10,000+ videos from 1,000+ creators; 55% of viewers are gone by 60 s; viewers decide in ~8 s; improving retention by 10 pp "correlates with a 25% increase in impressions"; videos with 50%+ AVD are "3x more likely to be recommended" — [Virvid](https://virvid.ai/blog/faceless-youtube-algorithm-retention-2026). Only 16.8% of videos cross 50% retention — [Vidrush](https://vidrush.ai/blog/faceless-youtube-channel-not-growing). The original Retention Rabbit report URL returned 404 when checked — [retentionrabbit.com (404)](https://www.retentionrabbit.com/blog/2025-youtube-audience-retention-benchmark-report)
- Benchmarks taught for 2025: 50%+ average retention on long-form, 70-85%+ completion on Shorts — [Virvid, mistakes killing watch time](https://virvid.ai/blog/mistakes-killing-watch-time-faceless-2026)
- 40-60% AVD is "excellent for most YouTube content"; "true crime channels regularly see 55-70%" — [Fluxnote](https://fluxnote.io/guides/faceless-channel-retention-strategies-2026)
- One vendor claims 5,000 views at 60% AVD "will consistently outrank" 50,000 views at 20% in suggested and search, and that moving channel AVD from 35% to 42% "can meaningfully shift" distribution — [Videoileo](https://www.videoileo.com/guides/youtube-retention-for-faceless-channels) (unverified claim)
- On-screen text during a Shorts hook is claimed to give 18% more watch time — [Virvid citing Zebracat](https://virvid.ai/blog/faceless-youtube-algorithm-retention-2026)
- Tooling for reading graphs: the youtube-agent-skill `retention.py` ingests a retention CSV to find "where they left, and why" — [repo README](https://github.com/jakeschincariol/youtube-agent-skill)
- Free Content defines retention as the average percentage watched, which YouTube and TikTok use to decide whether to show the video to more people, and calls the script "the tool that most affects retention, before editing" — [Free Content](https://freecontent.com.br/roteiro-canal-dark)

### Inferences
- YouTube itself does not publish an AVD threshold. The "50%" rule and the "3x more likely" claim are vendor folklore that circulates between AI-tool blogs.
- First-30s retention is discussed qualitatively (the ~8 s decision, 55% gone by 60 s), but I found no niche-specific first-30s benchmark.

### Gaps
- No official YouTube retention benchmark. No BR-specific retention dataset for dark channels.
- I found no sourced, step-by-step reading of graph shapes (spikes, cliffs, slopes) in the 2025-2026 sources I checked.

## 3. Titles, thumbnails, CTR and A/B testing

### Takeaway
Faceless packaging rules are: one big element, 3-5 words of text that complement the title rather than repeat it, contrast first, a curiosity gap without giving away the answer, and a consistent channel visual pattern that replaces the absent face. YouTube's official Test & Compare picks winners by watch-time share, not CTR. Gurus cite 4-6% CTR as healthy and under 3-4% as a reason to swap the thumbnail.

### Cited Findings
- Free Content's 7 rules for faceless thumbnails: (1) one large element covering at least a third of the image; (2) 3-5 words of text that complement the title (title "Por que o impedimento confunde tanto" + thumbnail "A REGRA MUDOU 7 VEZES"), always the same font, never smaller than a tenth of the height; (3) contrast before color, with a single accent color; (4) curiosity, not the answer ("O MOTIVO ERA UM CACHORRO" works; the full spoiler doesn't), but the video must deliver, or "derruba a retenção e, com o tempo, o canal"; (5) a channel pattern: "Em canal dark, o padrão visual é a identidade, já que não há rosto"; (6) no watermark or big logo, since the bottom-right is covered by the duration badge; (7) test with "Testar e comparar", and re-thumbnail old videos with CTR below 3-4% of feed impressions — [Free Content, thumbnail canal dark](https://freecontent.com.br/thumbnail-canal-dark)
- A BR dark-music guide: channels with CTR above 4-6% "crescem exponencialmente mais rápido"; a badly made thumbnail gets 1-2% CTR — [Agência Roque](https://www.agenciaroque.com.br/blog/thumbnail-para-canal-dark-de-musica-em-2026-o-guia-dos-80)
- BR tutorials teach emotional appeal (fear, curiosity) in thumbnail and title, e.g. "Se você tem menos de 18 anos..." — [YouTube: Como Fazer Thumbnail Viral para CANAL DARK](https://www.youtube.com/watch?v=vQl0D65Zfxk). Other tutorials call titles "a principal habilidade" for dark channels — [YouTube: Como criar BONS TÍTULOS para CANAL DARK](https://www.youtube.com/watch?v=ZE0fYrbIMQI) — and teach that swapping title and thumbnail can "ressuscitar" a video without re-scripting — [YouTube](https://www.youtube.com/watch?v=-baVeG2BrGc)
- Official YouTube guidance recommends "intriguing titles that spark curiosity and appeal to viewers who may not be looking for topic-specific content" (i.e., browse audiences) and "dynamic use of color and composition" — [YouTube Help, Thumbnail & title tips](https://support.google.com/youtube/answer/12340300?hl=en)
- **Test & Compare (official):** up to 3 titles, 3 thumbnails, or title+thumbnail combos; the winner is decided by "overall watch time share"; the test runs a few days up to 2 weeks; results are Winner, Performed Same, or Inconclusive (the first upload stays the default). Desktop Studio only, advanced features required; not available for Shorts, scheduled lives or premieres before they end, made-for-kids, mature-audience or private videos. Why not CTR: titles and thumbnails "help a viewer understand what the video is about so they don't waste time clicking the wrong videos... YouTube optimizes tests for overall watch time over other metrics like CTR" — [YouTube Help, A/B test titles & thumbnails](https://support.google.com/youtube/answer/16391400?hl=en)
- Creators note that a thumbnail with fewer clicks but longer sessions beats one with more clicks — [Thumbmagic](https://www.thumbmagic.co/blog/ab-test-youtube-thumbnails). r/youtubers users debate how to read results since the metric "is based on watch time instead of click-through rate" — [Reddit r/youtubers](https://www.reddit.com/r/youtubers/comments/1lwk43t/are_you_guys_using_the_3_thumbnail_test/)
- AI image tools: prayer/Bible dark channels are taught to generate every scene image with prompts ending "realista, cinematic, 4k" — [Criador Inteligente](https://criadorinteligente.com.br/crie-roteiros-magneticos-para-canal-dark-de-oracao-use-e-cresca-rapido/). BR tutorials review Leonardo AI for biblical dark channels — [YouTube](https://www.youtube.com/watch?v=gF574VGmFgw)

### Inferences
- Because Test & Compare optimizes for watch-time share, the official tool itself penalizes pure curiosity-bait packaging that over-promises. This lines up with the satisfaction framing in section 4.

### Gaps
- I found no official YouTube CTR benchmark. The 4-6% and 3-4% figures are guru heuristics.
- I found no sourced per-niche thumbnail style guide (e.g., horror vs finance vs prayer) beyond general rules.
- Midjourney, Ideogram and ChatGPT image use for thumbnails specifically is not sourced here.

## 4. Algorithm beliefs (official vs folklore)

### Takeaway
YouTube's own line (Todd Beaupré, Rene Ritchie, 2025) is "satisfaction" over raw engagement. That means surveys, likes/dislikes and context (device, time of day). They also say LLMs now understand video "ingredients", 80% dubbed watch time boosts multilingual reach, and old videos can resurface. Creator folklore adds that a high-CTR/low-satisfaction mismatch now actively hurts, but that comes from vendor blogs, not YouTube.

### Cited Findings
- Beaupré (Jan 2025): "we're trying to understand not just about the viewer's behavior and what they do, but how do they feel about the time they're spending"; signals include "likes, dislikes, these survey responses". The system uses "time of day and device" as context. "While CTR and watch time remain important, YouTube's system also accounts for user satisfaction gleaned through direct surveys" — [Search Engine Journal, 2025-01-27](https://www.searchenginejournal.com/how-youtubes-recommendation-system-works-in-2025/538379/)
- Beaupré: "Watch time may be more important in television versus mobile, or... in certain types of content like podcasts as opposed to music" — [Aleric Heck / AdOutreach, 2025-03-14](https://adoutreach.beehiiv.com/p/how-youtube-s-algorithm-really-works-in-2025-straight-from-youtube-s-director-of-growth)
- Beaupré on LLMs in recommendations: they understand "the ingredients of the dish... more elements of the video style"; "we want to be more like the expert chef and less like the memorized recipe" — [SEJ](https://www.searchenginejournal.com/how-youtubes-recommendation-system-works-in-2025/538379/)
- Beaupré on dubbing: "creators who dub at least 80% of the watch time... tend to have more success"; translated titles and descriptions should be uploaded as well — [SEJ](https://www.searchenginejournal.com/how-youtubes-recommendation-system-works-in-2025/538379/)
- Beaupré on old videos: a video can become "relevant again" in six months "to a different audience" — [SEJ](https://www.searchenginejournal.com/how-youtubes-recommendation-system-works-in-2025/538379/)
- YouTube's official playlist "Satisfaction and the Algorithm": Beaupré explains "why the YouTube algorithm looks at satisfaction, not raw engagement" — [YouTube playlist](https://www.youtube.com/playlist?list=PLcENZ_BnHadBFfYbkZzPRKnfu3XCxWJT5)
- Secondary/vendor claims: post-watch surveys use 1-5 stars and only 4-5 stars count as "valued watch time"; an ML model predicts ratings for non-surveyed viewers; Gemini-based semantic understanding can detect title/content mismatch; "high CTR with low satisfaction now actively hurts". It also cites the PLUM framework paper (Oct 2025), which reports +4.96% Shorts CTR in live tests — [CreatorSignal](https://www.creatorsignal.io/blog/youtube-satisfaction-algorithm-2026/); [PLUM paper, arXiv 2510.07784](https://arxiv.org/abs/2510.07784); [YouTube blog on recommendation system](https://blog.youtube/inside-youtube/on-youtubes-recommendation-system/) (the "4-5 stars = valued" detail is also repeated by [Oogwai](https://oogw.ai/intelligence/guides/how-youtube-recommends-videos); the "actively hurts" claim is CreatorSignal's interpretation, not a YouTube quote)
- Shorts reportedly run on a separate engine; Shorts satisfaction signals include surveys and "not interested" clicks — [Blck Alpaca](https://blckalpaca.at/en/knowledge-base/social-media/social-media-algorithms-distribution/youtube-algorithm-shorts-long-form)
- **Policy context:** on July 15, 2025, YouTube renamed its "repetitious content" YPP policy to "inauthentic content" to better identify mass-produced and repetitive content. Rene Ritchie called it "a minor update... This type of content has already been ineligible for monetisation for years, and its content viewers often consider spam" — [Marketing-Interactive](https://www.marketing-interactive.com/youtube-cracks-down-on-mass-produced-content-in-monetisation-policy-update); [DailyFly](https://www.dailyfly.com/2025/07/10/youtube-cracks-down-on-mass-produced-content-with-updated-monetization-policy/). BR creators frame this as "a queda dos canais dark com IA (a festa acabou)" — [YouTube, Bruno PH](https://www.youtube.com/watch?v=ruiFXDh_EJo) (title only)
- Comment-bait in BR faith content is pervasive: "Se essa palavra falou com você, comente 'amém' e eu te envio o resumo" — [Instagram reel](https://www.instagram.com/reel/DgGMCfZhRA6/); "Comente 'AMÉM' se você confia no meu abrigo e compartilhe este vídeo com alguém que precisa de esperança" — [TikTok](https://www.tiktok.com/@tesouros.verbais/video/7286645605814766854); "Comente amém se você crê" — [Instagram, Nov 2026](https://www.instagram.com/reel/Dfw5fO7Rfjb/). These are cross-platform examples; I could not tie a specific YouTube dark channel's public "comente amém" strategy statement to a source.

### Inferences
- YouTube's official messaging (satisfaction, surveys, watch-time-based A/B tests, the inauthentic-content policy) runs directly against mass-produced, curiosity-bait dark channels. Gurus have adapted by stressing "promise must be delivered" and the "híbrido" model (more human input).
- Comment-bait like "comente amém" targets engagement signals that Beaupré explicitly says matter less than satisfaction. Its algorithmic value is unproven, though it may still raise comment counts and community feel.

### Gaps
- I found no 2025-2026 official statements on upload cadence, tags, chapters, end screens or playlists. These were not covered in the sources retrieved. (Tags are widely believed to be minor, but I did not source that here.)
- I did not confirm browse vs search vs suggested traffic shares for dark channels.

## 5. Shorts vs long-form for dark channels

### Takeaway
Shorts pay roughly 3-14% of long-form RPM. The 2026 consensus is to use Shorts for discovery and long-form (8+ min, mid-rolls) for money, at a ratio of about 1 Short per 2-3 long-form videos among top performers in one dataset.

### Cited Findings
- AIR Media-Tech 2026 study of 274 channels (via Channel Farm): Shorts RPM is $0.07-0.20 and long-form RPM runs from under $3.50 (gaming) to ~$18 (education). Shorts RPM is 3-14% of long-form RPM in almost every niche (music the exception). It takes 11,000-34,000 Shorts views to match 1,000 long-form views. Shorts are ~a quarter of some channels' views but under 2% of income. The best channels ran ~1 Short per 2-3 long-form uploads — [Channel Farm, 2026-06-29, updated 2026-09-02](https://channel.farm/blog/youtube-shorts-vs-long-form-revenue-rpm-data)
- Revenue share: Shorts creators keep 45% of their allocation from the Shorts Creator Pool; long-form gets 55% of net watch-page ad revenue — [Channel Farm citing YouTube Help](https://channel.farm/blog/youtube-shorts-vs-long-form-revenue-rpm-data)
- Other RPM figures: Shorts consistently under $0.20 vs $3-6 for long-form — [Digiday](https://digiday.com/media/how-youtube-shorts-revenue-compares-to-long-form-video-revenue-for-creators/); $11.12 vs $0.32 RPM on one channel — [Facebook answers page](https://www.facebook.com/fb-answers/youtube-shorts-vs-video-revenue/); "$0.05 vs $5-$30", 240x more per view — [Fluxnote](https://fluxnote.io/guides/youtube-shorts-vs-long-form-rpm); Shorts CPMs rising, with some reporting +150% YoY and vidIQ citing a $0.10 Short RPM in 2025 — [Virvid](https://virvid.ai/blog/shorts-vs-long-form-revenue-reality-2026)
- BR Shorts scripting template: ~150 words / 60 s, no greeting, no subscribe ask — [Free Content](https://freecontent.com.br/roteiro-canal-dark)
- BR 2026 niche lists favor formats "em que cada vídeo tem a sua própria história ou resposta: histórias para dormir..." — [Clipflux](https://clipflux.ai/pt/guias/nichos-canal-dark)
- r/NewTubers discussion of Shorts vs long-form (snippet only) — [Reddit](https://www.reddit.com/r/NewTubers/comments/1na8eo3/what_is_better_in_general_youtube_shorts_or/); r/youtubebrasil "Canal Dark 2026 funciona ainda?" — [Reddit](https://www.reddit.com/r/youtubebrasil/comments/1w4h9ig/canal_dark_2026_funciona_ainda/)

### Inferences
- For BR channels monetizing in BRL, Shorts RPM is likely even lower than the US/UK figures above, which strengthens the shift to long-form or "dólar dark" (English-language) channels. This is an inference; I found no BR-specific Shorts RPM data.

### Gaps
- No sourced Shorts-to-long-form subscriber conversion rate.
- No sourced data on compilation strategy (stitching Shorts into long videos) for 2025-2026.

## 6. Emotional/psychological tactics and where creators say it crosses into manipulation

### Takeaway
The tactics taught are explicit: fear and curiosity in packaging, "dark" ominous tone, rising tension, promises of revelation, spiritual emotional CTAs, and "comente amém" engagement bait. Self-critique inside the ecosystem is mostly framed as "the promise must be delivered or retention and the channel die", not as ethics. I found little sourced self-criticism about manipulation.

### Cited Findings
- Taught triggers: "Apelo Emocional: use emoções fortes na thumbnail e título, como medo ou curiosidade" ("Se você tem menos de 18 anos...") — [YouTube tutorial](https://www.youtube.com/watch?v=vQl0D65Zfxk)
- Prayer-channel "gatilhos de retenção": "perguntas provocativas, suspense crescente, promessas de revelação, tensão emocional e pausas dramáticas", plus a "tom sombrio... estilo cinematográfico espiritual" and an emotional spiritual CTA — [Criador Inteligente](https://criadorinteligente.com.br/crie-roteiros-magneticos-para-canal-dark-de-oracao-use-e-cresca-rapido/)
- Direct-address and urgency hook formulas: "The Direct Address" ("if you..."), "The Warning" ("before you..."), "The Deadline" ("is changing") — [youtube-agent-skill hooks.json](https://raw.githubusercontent.com/Jakeschincariol/youtube-agent-skill/main/skills/yt-script/hooks.json)
- The ecosystem's own limit is that clickbait which doesn't deliver "derruba a retenção e, com o tempo, o canal" — [Free Content](https://freecontent.com.br/thumbnail-canal-dark). YouTube's line is that titles and thumbnails should keep viewers from "clicking the wrong videos" — [YouTube Help](https://support.google.com/youtube/answer/16391400?hl=en)
- Skepticism inside the BR scene: "Há muita gente a vender a ilusão de que basta copiar um prompt e o canal dark explode sozinho" — [Instagram, Dólar Dark](https://www.instagram.com/p/DgLuSbxiMnp/). Personal account: "Comecei um canal dark sem experiência | foi um erro" — [YouTube](https://www.youtube.com/watch?v=ciFzuOqBXLA)
- Engagement-bait examples ("comente amém... e eu te envio o resumo") — [Instagram](https://www.instagram.com/reel/DgGMCfZhRA6/); [TikTok](https://www.tiktok.com/@tesouros.verbais/video/7286645605814766854)

### Inferences
- In faith/prayer dark channels, "chosen one" style direct address plus comment-bait plus an anonymous, authoritative narrator create a parasocial pseudo-pastor dynamic. That is where manipulation risk concentrates. The sources show the tactics but do not show creators admitting it.

### Gaps
- No journalistic or academic 2025-2026 source found on manipulation by BR religious dark channels (my search returned only promo videos).
- No sourced creator statements that explicitly draw an ethical line, and no sourced examples of "chosen ones" or "this video found you for a reason" scripts on YouTube specifically.
