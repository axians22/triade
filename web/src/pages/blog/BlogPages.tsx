import { type ReactNode, useEffect, useState } from 'react';
import { Link, Route, Routes, useParams, useSearchParams } from 'react-router';
import { api, ApiError } from '../../lib/api.ts';
import type { BlogChannel, BlogChannelCard, BlogIndex, BlogPost, BlogPostCard } from '../../lib/types.ts';
import { avatarSvg, inkOn, svgDataUrl } from '../channels/identity-art.ts';
import { blogDate, blogText } from './blog-text.ts';
import { Offers } from './Offers.tsx';
import { SalesPage } from './SalesPage.tsx';

/** A channel without an identity yet still gets a page. */
const FALLBACK_COLORS = { background: '#14161a', primary: '#ffffff', accent: '#5b5ff0' } as const;
const colorsOf = (c: BlogChannelCard) => c.identity?.colors ?? FALLBACK_COLORS;
const subscribeUrl = (youtubeChannelId: string) => `https://www.youtube.com/channel/${encodeURIComponent(youtubeChannelId)}?sub_confirmation=1`;

type Loaded<T> = { state: 'loading' } | { state: 'missing' } | { state: 'error' } | { state: 'ok'; data: T };

/** Reads one public address; a new address shows "loading" again. */
function usePublic<T>(path: string): Loaded<T> {
  const [result, setResult] = useState<{ path: string; value: Loaded<T> }>({ path, value: { state: 'loading' } });
  useEffect(() => {
    let cancelled = false;
    api<T>('GET', path)
      .then((data) => !cancelled && setResult({ path, value: { state: 'ok', data } }))
      .catch((e: unknown) => !cancelled && setResult({ path, value: { state: e instanceof ApiError && (e.status === 404 || e.status === 400) ? 'missing' : 'error' } }));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return result.path === path ? result.value : { state: 'loading' };
}

function useTitle(title: string | null) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}

function Shell({ language, children }: { language?: string; children: ReactNode }) {
  return (
    <div lang={language} className="min-h-screen bg-bg text-ink">
      {children}
    </div>
  );
}

function Message({ language, kind }: { language?: string; kind: 'loading' | 'missing' | 'error' }) {
  const t = blogText(language);
  return (
    <Shell language={language}>
      <main className="mx-auto max-w-3xl px-4 py-24 text-center">
        <p role={kind === 'loading' ? 'status' : 'alert'} className="text-lg text-muted">
          {kind === 'loading' ? t.loading : kind === 'missing' ? t.notFound : t.error}
        </p>
        {kind !== 'loading' && (
          <p className="mt-4">
            <Link to="/blog" className="text-brand underline">
              {t.back}
            </Link>
          </p>
        )}
      </main>
    </Shell>
  );
}

function Avatar({ channel, size }: { channel: BlogChannelCard; size: number }) {
  return <img src={svgDataUrl(avatarSvg(channel.title, { colors: colorsOf(channel) }))} alt="" width={size} height={size} className="shrink-0 rounded-full" style={{ width: size, height: size }} />;
}

function SubscribeLink({ channel, youtubeChannelId }: { channel: BlogChannelCard; youtubeChannelId: string }) {
  const { accent } = colorsOf(channel);
  return (
    <a href={subscribeUrl(youtubeChannelId)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold" style={{ background: accent, color: inkOn(accent) }}>
      {blogText(channel.language).subscribe}
    </a>
  );
}

/** The top of every page of a channel, in the channel's colours. */
function ChannelHeader({ channel, youtubeChannelId, compact = false }: { channel: BlogChannelCard; youtubeChannelId: string | null; compact?: boolean }) {
  const { background, primary } = colorsOf(channel);
  const ink = inkOn(background);
  const Name = compact ? 'p' : 'h1';
  return (
    <header style={{ background, color: ink }}>
      <div className={`mx-auto flex max-w-5xl flex-col gap-4 px-4 sm:flex-row sm:items-center ${compact ? 'py-4' : 'py-10 sm:py-14'}`}>
        <Avatar channel={channel} size={compact ? 48 : 96} />
        <div className="min-w-0 flex-1">
          <Name className={`font-extrabold tracking-tight ${compact ? 'text-xl' : 'text-3xl sm:text-5xl'}`} style={{ color: primary }}>
            {compact ? <Link to={`/blog/${channel.slug}`}>{channel.title}</Link> : channel.title}
          </Name>
          {channel.identity && <p className={compact ? 'text-sm opacity-90' : 'mt-2 text-lg opacity-90 sm:text-xl'}>{channel.identity.tagline}</p>}
        </div>
        {youtubeChannelId && <SubscribeLink channel={channel} youtubeChannelId={youtubeChannelId} />}
      </div>
    </header>
  );
}

function PostGrid({ slug, language, posts }: { slug: string; language: string; posts: BlogPostCard[] }) {
  const vertical = posts.length > 0 && posts.every((p) => p.aspect === '9:16');
  return (
    <ul className={`grid gap-5 ${vertical ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
      {posts.map((p) => (
        <li key={p.id}>
          <Link to={`/blog/${slug}/${p.id}`} className="group block overflow-hidden rounded-xl border border-line bg-surface">
            <img
              src={`https://i.ytimg.com/vi/${encodeURIComponent(p.id)}/hqdefault.jpg`}
              alt=""
              loading="lazy"
              className={`w-full bg-sunken object-cover ${vertical ? 'aspect-[9/16]' : 'aspect-video'}`}
            />
            <div className="p-3">
              <h3 className="font-semibold leading-snug group-hover:underline">{p.title}</h3>
              <p className="mt-1 text-xs text-muted">
                <time dateTime={p.publishedAt}>{blogDate(p.publishedAt, language)}</time>
              </p>
              {!vertical && p.excerpt && <p className="mt-2 text-sm text-muted">{p.excerpt}</p>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** /blog: every public channel, under its theme. */
export function BlogIndexPage() {
  const res = usePublic<BlogIndex>('/public/blog');
  const language = typeof navigator === 'undefined' ? 'en' : navigator.language;
  const t = blogText(language);
  useTitle(t.channels);
  if (res.state !== 'ok') return <Message language={language} kind={res.state} />;
  return (
    <Shell language={language}>
      <main className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-3xl font-extrabold tracking-tight">{t.channels}</h1>
        {res.data.themes.length === 0 && <p className="mt-6 text-muted">{t.noVideos}</p>}
        {res.data.themes.map((n) => (
          <section key={n.id} aria-label={n.name ?? t.channels} className="mt-8">
            {n.name && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{n.name}</h2>}
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {n.channels.map((c) => {
                const { background, primary } = colorsOf(c);
                const ct = blogText(c.language);
                return (
                  <li key={c.slug}>
                    <Link to={`/blog/${c.slug}`} lang={c.language} className="flex items-center gap-4 rounded-xl p-5" style={{ background, color: inkOn(background) }}>
                      <Avatar channel={c} size={64} />
                      <span className="min-w-0">
                        <span className="block text-xl font-bold" style={{ color: primary }}>
                          {c.title}
                        </span>
                        {c.identity && <span className="block text-sm opacity-90">{c.identity.tagline}</span>}
                        <span className="mt-1 block text-xs opacity-75">
                          {c.posts} {c.posts === 1 ? ct.video : ct.videosCount}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
    </Shell>
  );
}

/** /blog/:slug: the channel's identity and its videos that are public on YouTube. */
export function BlogChannelPage() {
  const { slug = '' } = useParams();
  const [search] = useSearchParams();
  const asked = /^[1-9]\d{0,5}$/.test(search.get('page') ?? '') ? Number(search.get('page')) : 1;
  const res = usePublic<BlogChannel>(`/public/blog/${encodeURIComponent(slug)}${asked > 1 ? `?page=${asked}` : ''}`);
  const channel = res.state === 'ok' ? res.data : null;
  // Older pages of videos (?page=2…) do not repeat the sale.
  const product = channel && channel.page === 1 ? channel.product : null;
  const offers = channel && channel.page === 1 && channel.offers.items.length > 0 ? <Offers channel={channel} /> : null;
  useTitle(channel ? (product ? `${product.headline} · ${channel.title}` : channel.identity ? `${channel.title}: ${channel.identity.tagline}` : channel.title) : null);
  if (!channel) return <Message kind={res.state === 'ok' ? 'loading' : res.state} />;
  const t = blogText(channel.language);
  const pager = (channel.page > 1 || channel.page * channel.pageSize < channel.posts) && (
    <nav aria-label={t.pages} className="mt-8 flex justify-between gap-4 text-sm font-medium">
      {channel.page > 1 ? (
        <Link rel="prev" to={channel.page === 2 ? `/blog/${channel.slug}` : `/blog/${channel.slug}?page=${channel.page - 1}`} className="text-brand underline">
          ← {t.newer}
        </Link>
      ) : (
        <span />
      )}
      {channel.page * channel.pageSize < channel.posts && (
        <Link rel="next" to={`/blog/${channel.slug}?page=${channel.page + 1}`} className="text-brand underline">
          {t.older} →
        </Link>
      )}
    </nav>
  );
  if (product) {
    return (
      <SalesPage
        channel={channel}
        product={product}
        offers={offers}
        videos={
          <>
            <PostGrid slug={channel.slug} language={channel.language} posts={channel.items} />
            {pager}
          </>
        }
      />
    );
  }
  return (
    <Shell language={channel.language}>
      <ChannelHeader channel={channel} youtubeChannelId={channel.youtubeChannelId} />
      <main className="mx-auto max-w-5xl px-4 py-10">
        {channel.identity && (
          <section aria-labelledby="blog-about" className="max-w-2xl">
            <h2 id="blog-about" className="text-sm font-semibold uppercase tracking-wide text-muted">
              {t.about}
            </h2>
            <p className="mt-2 whitespace-pre-wrap text-lg leading-relaxed">{channel.identity.about}</p>
          </section>
        )}
        {offers && <div className="mt-10">{offers}</div>}
        <section aria-labelledby="blog-videos" className="mt-10">
          <h2 id="blog-videos" className="mb-4 text-2xl font-bold">
            {t.videos}
          </h2>
          {channel.items.length === 0 ? <p className="text-muted">{t.noVideos}</p> : <PostGrid slug={channel.slug} language={channel.language} posts={channel.items} />}
          {pager}
        </section>
      </main>
      <Footer language={channel.language} />
    </Shell>
  );
}

/** /blog/:slug/:videoId: the video and its narration as the article. */
export function BlogPostPage() {
  const { slug = '', videoId = '' } = useParams();
  const res = usePublic<BlogPost>(`/public/blog/${encodeURIComponent(slug)}/${encodeURIComponent(videoId)}`);
  const post = res.state === 'ok' ? res.data : null;
  useTitle(post ? `${post.title} · ${post.channel.title}` : null);
  if (!post) return <Message kind={res.state === 'ok' ? 'loading' : res.state} />;
  const { channel } = post;
  const t = blogText(channel.language);
  const vertical = post.aspect === '9:16';
  const paragraphs = post.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <Shell language={channel.language}>
      <ChannelHeader channel={channel} youtubeChannelId={channel.youtubeChannelId} compact />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <article>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{post.title}</h1>
          <p className="mt-2 text-sm text-muted">
            <time dateTime={post.publishedAt}>{blogDate(post.publishedAt, channel.language)}</time>
          </p>
          <div className={`mt-6 overflow-hidden rounded-xl bg-sunken ${vertical ? 'mx-auto aspect-[9/16] max-w-xs' : 'aspect-video'}`}>
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(post.id)}`}
              title={post.title}
              loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              // The YouTube player needs both; it is another origin, so it gains nothing over this page.
              // oxlint-disable-next-line react/iframe-missing-sandbox
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              referrerPolicy="strict-origin-when-cross-origin"
              className="size-full border-0"
            />
          </div>
          <p className="mt-3 text-center text-sm">
            <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(post.id)}`} target="_blank" rel="noreferrer" className="text-brand underline">
              {t.watch}
            </a>
          </p>
          <div className="mt-8 flex flex-col gap-4 text-lg leading-relaxed">
            {paragraphs.map((p, i) => (
              // The paragraphs of one fixed text: their order never changes.
              // oxlint-disable-next-line react/no-array-index-key
              <p key={i}>{p}</p>
            ))}
          </div>
          {post.tags.length > 0 && (
            <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags">
              {post.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-sunken px-3 py-1 text-sm text-muted">
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </article>
        {post.more.length > 0 && (
          <section aria-labelledby="blog-more" className="mt-12">
            <h2 id="blog-more" className="mb-4 text-xl font-bold">
              {t.more}
            </h2>
            <PostGrid slug={channel.slug} language={channel.language} posts={post.more} />
          </section>
        )}
      </main>
      <Footer language={channel.language} />
    </Shell>
  );
}

function Footer({ language }: { language: string }) {
  return (
    <footer className="border-t border-line">
      <p className="mx-auto max-w-5xl px-4 py-6 text-sm text-muted">
        <Link to="/blog" className="underline">
          {blogText(language).back}
        </Link>
      </p>
    </footer>
  );
}

export function BlogRoutes() {
  return (
    <Routes>
      <Route index element={<BlogIndexPage />} />
      <Route path=":slug" element={<BlogChannelPage />} />
      <Route path=":slug/:videoId" element={<BlogPostPage />} />
      <Route path="*" element={<Message kind="missing" />} />
    </Routes>
  );
}
