/** The public pages speak the language of the channel (the panel itself stays in English, ADR 0013). */
const TEXT = {
  en: { channels: 'Channels', videos: 'Videos', about: 'About', subscribe: 'Subscribe on YouTube', watch: 'Watch on YouTube', noVideos: 'No videos yet. Come back soon.', more: 'More from this channel', notFound: 'This page does not exist.', back: 'All channels', newer: 'Newer videos', older: 'Older videos', pages: 'Pages', loading: 'Loading…', video: 'video', videosCount: 'videos', error: 'The page could not be loaded. Try again in a moment.' },
  pt: { channels: 'Canais', videos: 'Vídeos', about: 'Sobre', subscribe: 'Inscreva-se no YouTube', watch: 'Assistir no YouTube', noVideos: 'Ainda não há vídeos. Volte em breve.', more: 'Mais deste canal', notFound: 'Esta página não existe.', back: 'Todos os canais', newer: 'Vídeos mais novos', older: 'Vídeos mais antigos', pages: 'Páginas', loading: 'Carregando…', video: 'vídeo', videosCount: 'vídeos', error: 'Não foi possível carregar a página. Tente de novo em instantes.' },
  es: { channels: 'Canales', videos: 'Videos', about: 'Acerca de', subscribe: 'Suscríbete en YouTube', watch: 'Ver en YouTube', noVideos: 'Aún no hay videos. Vuelve pronto.', more: 'Más de este canal', notFound: 'Esta página no existe.', back: 'Todos los canales', newer: 'Videos más nuevos', older: 'Videos más antiguos', pages: 'Páginas', loading: 'Cargando…', video: 'video', videosCount: 'videos', error: 'No se pudo cargar la página. Inténtalo de nuevo en un momento.' },
} as const;

export type BlogText = { [K in keyof (typeof TEXT)['en']]: string };

/** The texts for a BCP-47 tag (pt-BR -> pt); English when the language has no translation here. */
export function blogText(language: string | undefined): BlogText {
  const base = (language ?? 'en').toLowerCase().split('-')[0] as keyof typeof TEXT;
  return TEXT[base] ?? TEXT.en;
}

export function blogDate(iso: string, language: string): string {
  try {
    return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
