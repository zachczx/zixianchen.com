# Zixian's personal website

A statically generated Astro portfolio and blog, deployed through Cloudflare Workers Static Assets.

Astro owns routing, content, and rendering. Browser JavaScript is limited to focused interactions such as navigation state, Pagefind blog search, theme persistence, the contact form, screenshot galleries, and the animated canvas.

## Click events

Umami loads on every page except the 404. Beyond pageviews it records these events, sent only from the production domains:

| Event          | Sent when                                      | Properties                                         |
| -------------- | ---------------------------------------------- | -------------------------------------------------- |
| `project-link` | A visitor opens a project's site, repo or demo | `project`, `link` (`url`, `repo`, `demo`), `place` |
| `profile-link` | A visitor opens LinkedIn or GitHub             | `site`, `place`                                    |
| `contact-sent` | The contact API accepts a message              | none; never add form contents                      |

Links use `data-umami-event` attributes, which the tracker reads itself. Only put them on links that open a new tab: for same-tab links the tracker holds the navigation until its own request finishes.

`data-performance="true"` on the script also records Core Web Vitals (LCP, INP, CLS), FCP and TTFB from real visits. PostHog does not collect them: its slim build leaves that extension out.

## PostHog

PostHog loads on every page except the 404, on production builds served from `zixianchen.com` or `www.zixianchen.com`, when `PUBLIC_POSTHOG_KEY` is configured. Development is off by default; preview domains and builds without a key do not load the SDK. Umami stays enabled alongside it and keeps the click events above.

The site uses PostHog's slim build (`posthog-js/dist/module.slim`) and starts it after the page's `load` event, so visitors who leave before then are not counted.

Copy `.env.example` to `.env` for a local build, and configure the same public values in the hosting build environment. Use this site's PostHog project token, not a personal API key. Browser requests default to the proxy at `https://phz.zixianchen.com`; `PUBLIC_POSTHOG_HOST` can override it. The dashboard host remains `https://us.posthog.com` (`PUBLIC_POSTHOG_UI_HOST`). The proxy must forward events, feature flags, survey requests, remote configuration (`/array/*`), and SDK assets (`/static/*`). These values are embedded by Astro during the build; changing Worker runtime variables alone does not update them.

The blog uses a custom inline form immediately after each listed article. The [Blog article feedback survey](https://us.posthog.com/project/604259/surveys/01a08f68-1080-0000-b817-2c3f4e1b3d1a) must be launched with **API** presentation. Its supported schema is one three-choice question followed by one optional open-text question. Questions and choices are loaded from PostHog; changing the schema requires updating the form. Stopped, missing, unlaunched, or incompatible surveys stay hidden. The blog owns article eligibility; PostHog's popup delays and global display frequency are not used.

The form asks whether the article was relevant, offers an optional comment, and requires an explicit send. It inherits the blog's dark/light theme. A successful response is remembered per canonical article path in this browser; reading another article remains eligible immediately. No popup or cooldown is needed. Clearing storage or using another browser allows another response; this is a courtesy guard, not an authenticated voting system.

Submissions use PostHog's public capture endpoint through the managed proxy and the SDK's anonymous identity. The form waits for an accepted response, then shows thanks. Failed requests retain the response and offer retry with the same event UUID and payload. No answer text is stored locally. Responses carry `article_path`, `article_title`, the canonical URL, stable question IDs, and a submission ID. Break down `survey sent` by `article_path` to review individual articles. Survey impressions are captured only when the inline form enters the viewport. Automatic PostHog survey rendering is disabled to prevent duplicate popups.

The proxy is provisioned through PostHog's managed proxy service. Cloudflare DNS points `phz.zixianchen.com` at its assigned CNAME; no additional Worker proxy is required. Keep this separate from the website's static-assets/contact Worker.

### Local survey validation

For manual testing, set `PUBLIC_POSTHOG_TEST_MODE=true` and `PUBLIC_POSTHOG_TEST_KEY` to a **separate test project's public token**, then run `pnpm dev` on localhost. Create an API survey with the supported schema in the test project and update the development survey ID in `article-feedback.ts` to match. The test key must differ from `PUBLIC_POSTHOG_KEY`; production builds and remote preview hosts cannot use this bypass. Restart the dev server after environment changes.

Run `pnpm exec playwright install chromium` once, then `pnpm test:feedback` for repeatable browser checks. The tests use the installed PostHog SDK and custom survey UI with isolated network fixtures, verifying proxy paths, answers in serialized submission events, article-specific completion, repeat eligibility on other articles, retry, launch state, responsive display and theme switching, and blocked-request behavior. They do not send fake responses to PostHog. A separate local Astro server and temporary caches/results run under `.tmp/feedback-tests`, cleaned before and after each run. These tests verify the integration; a deployed first-event check is still needed to verify the hosting build variables and account settings.

The integration captures pageviews, page leaves (for time on page) and survey events. Automatic interaction/form capture, dead-click capture, session replay, performance capture and exception capture are disabled. Visitors are not explicitly identified. PostHog uses its default browser persistence for anonymous identity and survey state; survey answers are sent to PostHog. Keep questions focused and avoid requesting sensitive information.

After deployment, verify a pageview reaches the correct project and preview a targeted survey on the production domain. Check display and submission, including a narrow mobile viewport. Blocked PostHog requests should leave navigation and the contact form usable. Localhost is intentionally excluded, even when previewing a production build.

See [PostHog survey installation](https://posthog.com/docs/surveys/installation) and [JavaScript configuration](https://posthog.com/docs/libraries/js/config).
