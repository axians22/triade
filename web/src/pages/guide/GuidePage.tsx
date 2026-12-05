import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Card, Notice, PageHeader } from '../../components/ui.tsx';

/**
 * The in-panel guide: the path from an empty panel to the first video, one step per screen. Each step has a short
 * silent clip with burned-in captions (WebM) and screenshots (WebP) in public/guide, both types server.mjs serves. They
 * were recorded in local mode with example values in place of the admin e-mail, the Google client id and the public
 * address. Record them again when a screen changes.
 */

interface Shot {
  file: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
  /** A phone capture stays narrow. */
  kind?: 'phone';
}

interface Step {
  id: string;
  title: string;
  /** Where the step happens: a panel page, or text when it is outside the panel. */
  where: { label: string; to?: string };
  body: ReactNode;
  /** The clip of this step, a file name in public/guide without its extension. */
  clip?: string;
  shots: Shot[];
}

const Ui = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap rounded border border-line bg-sunken px-1.5 py-0.5 text-[0.8125rem] font-medium">{children}</span>;

const Terms = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
    {items.map(([term, text]) => (
      <div key={term} className="contents">
        <dt className="font-medium">{term}</dt>
        <dd className="text-muted">{text}</dd>
      </div>
    ))}
  </dl>
);

export const GUIDE_STEPS: readonly Step[] = [
  {
    id: 'api-keys',
    clip: 'api-keys',
    title: 'Add the API keys',
    where: { label: 'Settings › API keys', to: '/settings?tab=keys' },
    body: (
      <>
        <p>
          Each service has its own field, with a link to the page that creates the key. Paste the key, press <Ui>Save</Ui>, then <Ui>Test key</Ui>. A saved key shows a green <Ui>Saved</Ui> badge and only its last 4
          characters.
        </p>
        <Terms
          items={[
            ['YouTube Data API', 'Needed by Discovery. Use the same Google Cloud project as the Google client of step 2.'],
            ['One AI provider', 'One is enough (Gemini, Groq, Cerebras…). It writes the draft content and the video scripts.'],
            ['Pexels or Pixabay', 'One stock footage key is needed to render videos; Pexels is used when both are saved. Discovery does not use them.'],
          ]}
        />
        <Notice tone="warn">Without a Pexels or a Pixabay key, a video stops at the render step.</Notice>
      </>
    ),
    shots: [{ file: 'api-keys', width: 1920, height: 2070, alt: 'The API keys tab of Settings, with the Pexels, Pixabay, YouTube Data API, Google Gemini and Groq fields', caption: 'YouTube Data API and Groq are saved; Pexels has no key yet.' }],
  },
  {
    id: 'google-client',
    clip: 'google-client',
    title: 'Set up the Google client',
    where: { label: 'Settings › Google', to: '/settings?tab=google' },
    body: (
      <>
        <p>The OAuth client (type “Web application”) is what lets the panel connect YouTube channels. The tab shows what to register in Google Cloud, under APIs &amp; Services › Credentials:</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Copy the <strong>Authorized JavaScript origins</strong> and the <strong>Authorized redirect URI</strong> with <Ui>Copy</Ui> and paste them into the OAuth client.
          </li>
          <li>
            Paste the <strong>Client ID</strong> and the <strong>Client secret</strong> here and save.
          </li>
          <li>On the Google consent screen, add the account that owns the channel as a test user.</li>
        </ol>
      </>
    ),
    shots: [{ file: 'google-client', width: 1920, height: 1305, alt: 'The Google tab of Settings, with the authorized origins, the redirect URI, the Client ID and the Client secret', caption: 'The addresses and the Client ID in this picture are examples.' }],
  },
  {
    id: 'discovery-settings',
    clip: 'discovery-settings',
    title: 'Tune Discovery (optional)',
    where: { label: 'Settings › Discovery', to: '/settings?tab=discovery' },
    body: (
      <>
        <p>The defaults work. Change them to search other topics or to spend less quota.</p>
        <Terms
          items={[
            ['Seed topics', 'One broad topic per line. Each topic is searched in each selected language.'],
            ['Languages', 'English (US), Portuguese (Brazil) and Spanish (Mexico).'],
            ['Outlier ratio', 'How many times above its own channel’s median a video must be. Default: 3.'],
            ['Last (days)', 'Only videos published in this window count. Default: 30.'],
            ['Quota units per run', 'The quota ceiling of one run. A topic × language costs 100 to 200 units; the project has 10,000 a day, shared with uploads (about 1,600 each).'],
            ['Every week', 'Runs by itself on Mondays, 06:00 UTC.'],
          ]}
        />
        <p>
          Press <Ui>Save settings</Ui> when you are done.
        </p>
      </>
    ),
    shots: [{ file: 'discovery-settings', width: 1920, height: 1599, alt: 'The Discovery tab of Settings, with the seed topics, the languages, the outlier ratio, the window in days and the quota per run' }],
  },
  {
    id: 'run-discovery',
    clip: 'run-discovery',
    title: 'Run Discovery',
    where: { label: 'Discovery', to: '/discovery' },
    body: (
      <>
        <p>
          Press <Ui>Run now</Ui>. The <strong>Latest run</strong> box updates by itself: how many topic × language pairs were searched, how much quota was spent and how many candidates were found. A run takes a few
          minutes.
        </p>
        <p>
          The yellow “Stopped at the quota budget” message is not an error: the run reached its quota ceiling, and the next one continues with the topics that were left. In the picture, 21 of 45 pairs were searched; run
          it again on another day to cover them all.
        </p>
      </>
    ),
    shots: [
      { file: 'discovery-run', width: 1920, height: 1200, alt: 'The Discovery page with the Run now button, the Latest run box and the language and status filters', caption: 'Below the box: the language filter and the status filter (New, Created, Dismissed, All).' },
      { file: 'discovery-phone', width: 780, height: 1688, kind: 'phone', alt: 'The same Discovery page at phone width', caption: 'The page also works on a phone.' },
    ],
  },
  {
    id: 'pick-niche',
    clip: 'pick-niche',
    title: 'Read the candidates and pick a channel',
    where: { label: 'Discovery', to: '/discovery' },
    body: (
      <>
        <p>Each card is a candidate channel, highest score first.</p>
        <Terms
          items={[
            ['Score', 'Grows with more distinct channels, more views and a higher ratio.'],
            ['Outlier channels', 'How many different channels had an outlier. The number that matters most: many channels mean demand, a single one may be luck.'],
            ['Median ratio', 'How many times above their channel’s median the outliers were.'],
            ['Draft content', 'The content drafted by the AI. Click to open it.'],
            ['Outlier videos', 'Up to 10 sample videos with views, ratio, length and channel. The title opens the video on YouTube.'],
          ]}
        />
        <p>
          Before deciding, open a few sample videos and check that they really are about the topic and in the language. In the card below the candidate is Portuguese, yet several samples are in English and Hindi: a
          search by most viewed brings videos from elsewhere, so the score alone is not enough.
        </p>
        <p>
          <Ui>Create channel</Ui> creates the channel with the draft as its first content. <Ui>Set up channel</Ui> then takes you through its steps: pick the theme it belongs to and go on. <Ui>Dismiss</Ui> removes the candidate from the new ones.
        </p>
      </>
    ),
    shots: [
      {
        file: 'candidate',
        width: 1680,
        height: 2406,
        alt: 'The candidate card Quick Motivational Shorts: score 1750.1, 39 outlier channels, median ratio 65.3, the draft content open, ten sample videos and the buttons at the end',
        caption: 'The sample videos come after the draft content, and the buttons are at the end of the card.',
      },
    ],
  },
  {
    id: 'theme-channel',
    title: 'Put the channel in a theme',
    where: { label: 'Themes', to: '/themes' },
    body: (
      <>
        <p>
          A <strong>theme</strong> is a broad subject, such as Sport or Comedy. Each theme holds channels, and each channel is one subject with its own content, YouTube account and page.
        </p>
        <p>
          Press <Ui>+ New</Ui> to register one by hand, in steps: theme, channel, content, reference videos, YouTube and page. YouTube can be left for later: the page and the videos can be made before connecting. Each step is saved, so you can stop and come back with <Ui>Continue setup</Ui>. <Ui>Find one for me</Ui> goes to Discovery instead.
        </p>
      </>
    ),
    shots: [],
  },
  {
    id: 'review-content',
    title: 'Review the content',
    where: { label: 'Themes', to: '/themes' },
    body: (
      <>
        <p>
          The content of a channel is the editorial line every video of it follows: narrator, topic, promise, structure, tone, audience, duration and forbidden topics. An AI draft is a starting point, so read all of it before producing.
        </p>
        <p>
          Describe the channel in the <strong>Prompt</strong> and press <Ui>Generate content</Ui>: the AI fills every field, and <strong>All fields</strong> lets you adjust them. Later, open the channel, go to the <strong>Settings</strong> tab and press <Ui>Edit content</Ui>. Each edit saves a new version, and the history stays on the same tab.
        </p>
      </>
    ),
    shots: [],
  },
  {
    id: 'create-channel',
    title: 'Create the channel on YouTube',
    where: { label: 'On YouTube, outside the panel' },
    body: (
      <>
        <p>The panel does not create the channel on YouTube; it connects to one that already exists.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Need a name? In the channel’s <strong>Settings</strong> tab, go to <strong>Channel name ideas</strong>, type the language and press <Ui>Suggest names</Ui>. Picking one in the <Ui>Channel name</Ui> list renames the channel in the panel. Check on YouTube that the name and the handle are free.
          </li>
          <li>
            Create the channel as a <strong>Brand Account</strong>, or in a Google account used only for it.
          </li>
          <li>Give the channel its own name. YouTube suggests the name of your Google account; change it.</li>
          <li>Leave the contact e-mail of the About tab empty unless you want it to be public.</li>
        </ul>
        <p>Viewers see only the channel’s name, handle and picture. The e-mail and the name of the Google account are not shown.</p>
      </>
    ),
    shots: [],
  },
  {
    id: 'connect-channel',
    title: 'Connect YouTube',
    where: { label: 'Themes', to: '/themes' },
    body: (
      <>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Open the channel, go to the <strong>Settings</strong> tab and find <strong>YouTube</strong>.
          </li>
          <li>
            In <strong>Language</strong>, type the language of the videos, such as <code>pt-BR</code>, <code>en</code> or <code>es</code>. A channel already started without YouTube keeps its language.
          </li>
          <li>
            Press <Ui>Connect channel</Ui> and sign in to Google with the account that owns the channel. Allow upload access.
          </li>
        </ol>
        <p>
          Connecting can wait. In the <strong>Videos</strong> tab, <Ui>Start making videos</Ui> and, in the <strong>Sales page</strong> tab, <Ui>Create the page</Ui> start the channel without YouTube. Rendered videos show <strong>Waiting for YouTube</strong> and are posted, as private, once the account is connected.
        </p>
        <p>A channel takes one YouTube account, and a YouTube account can be connected to one channel only. For another language, create another channel.</p>
        <Notice tone="warn">While the Google app is in Testing mode, the authorization lasts 7 days. Themes warns under Needs you when a connection is about to end; reconnect in the channel’s settings.</Notice>
      </>
    ),
    shots: [],
  },
  {
    id: 'sales-page',
    title: 'Name the page and add what you sell (optional)',
    where: { label: 'Themes', to: '/themes' },
    body: (
      <>
        <p>
          Each channel has one public page, which can be online before YouTube is connected. In the <strong>Sales page</strong> tab, give it a name, set its address, register the main product and add up to 6 cards with other things you offer. Paid cards only show once the product has the seller’s identification.
        </p>
      </>
    ),
    shots: [],
  },
  {
    id: 'first-video',
    title: 'Get the first video',
    where: { label: 'Themes', to: '/themes' },
    body: (
      <>
        <p>
          You do not have to type anything. With <Ui>Automation mode</Ui> set to <Ui>Automatic</Ui> (
          <Link to="/settings?tab=automation" className="text-brand underline">
            Settings › Automation
          </Link>
          ), every connected channel gets a new video by itself, 2 to 3 a week: the AI takes the next outlier video of its references (the ones Discovery found, or the ones you searched with <Ui>Find reference videos</Ui>) and writes an original topic that uses the same angle, in the language of the channel. In <Ui>Suggest</Ui> mode the topic waits on the channel until you press <Ui>Make this video</Ui>.
        </p>
        <p>
          Open the channel in Themes. Its <strong>Videos</strong> tab says when the next video comes, or why none does, and <Ui>Generate new video</Ui> makes one right away from the next outlier. <strong>Needs you</strong>, at the top of Themes, lists what is waiting for you.{' '}
          <Link to="/videos/new" className="text-brand underline">
            Write a topic by hand
          </Link>{' '}
          stays for a topic you want to type yourself:
        </p>
        <Terms
          items={[
            ['Channel', 'The channel that receives the video.'],
            ['Topic', 'What the video is about, up to 200 characters.'],
            ['How it should be', 'Optional, up to 1,000 characters: the angle, points to cover, things to avoid.'],
          ]}
        />
        <p>
          Every video goes through three steps (script, render and upload), which you follow on the channel. It reaches YouTube as <strong>private</strong> (once the channel is connected): watch it, review it and publish it yourself in YouTube Studio.
        </p>
      </>
    ),
    shots: [],
  },
];

function Figure({ shot }: { shot: Shot }) {
  const img = <img src={`/guide/${shot.file}.webp`} alt={shot.alt} width={shot.width} height={shot.height} loading="lazy" className="block h-auto w-full" />;
  return (
    <figure className="flex flex-col gap-2">
      <div className={`overflow-hidden rounded-md border border-line ${shot.kind === 'phone' ? 'max-w-72' : ''}`}>{img}</div>
      {shot.caption && <figcaption className="text-xs text-muted">{shot.caption}</figcaption>}
    </figure>
  );
}

/** From an empty panel to the first video, step by step, with a link to the page of each step. */
export function GuidePage() {
  return (
    <div>
      <PageHeader title="Guide" description="From an empty panel to the first video: find a channel idea with proof, put it in a theme, review its content, connect YouTube and ask for a video." />
      <Notice>Steps 1 to 10 need an admin. A moderator can ask for videos (step 11) once a channel is connected or started without YouTube.</Notice>

      <nav aria-label="Guide steps" className="mt-6">
        <ol className="flex flex-wrap gap-2">
          {GUIDE_STEPS.map((s, i) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1.5 pr-3 text-sm hover:bg-sunken">
                <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-sunken text-xs font-semibold tabular-nums">
                  {i + 1}
                </span>
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-6 flex flex-col gap-6">
        {GUIDE_STEPS.map((s, i) => (
          <Card key={s.id}>
            <div id={s.id} className="flex scroll-mt-4 flex-wrap items-center gap-x-3 gap-y-2">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold tabular-nums text-on-brand">
                {i + 1}
              </span>
              <h2 className="min-w-0 flex-1 text-lg font-semibold">
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </h2>
              {s.where.to ? (
                <Link to={s.where.to} className="text-sm font-medium text-brand underline">
                  Open {s.where.label}
                </Link>
              ) : (
                <span className="text-sm text-muted">{s.where.label}</span>
              )}
            </div>
            <div className="mt-4 flex max-w-prose flex-col gap-3 text-sm leading-relaxed">{s.body}</div>
            {s.clip && (
              <figure className="mt-5 flex max-w-3xl flex-col gap-2">
                <video src={`/guide/${s.clip}.webm`} width={1280} height={720} controls muted playsInline preload="metadata" aria-label={`Clip of step ${i + 1}: ${s.title}`} className="block h-auto w-full rounded-md border border-line bg-sunken" />
                <figcaption className="text-xs text-muted">A short silent clip of this step, with captions.</figcaption>
              </figure>
            )}
            {s.shots.length > 0 && (
              <div className="mt-5 flex flex-col gap-5">
                {s.shots.map((shot) => (
                  <Figure key={shot.file} shot={shot} />
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
