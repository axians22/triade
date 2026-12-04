/** The fixed words of a sales page (ADR 0021), in the language of the channel. What the product says comes from the panel. */
const fill = (text: string, values: Record<string, string | number>) => text.replaceAll(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

const TEXT = {
  en: {
    size: 'Text size', smaller: 'Smaller text', larger: 'Larger text',
    buyFor: 'Buy for {price}', under: '{days} days to get your money back, counted from delivery',
    page: 'page', pages: 'pages', price: 'price', days: '{days} days', toWithdraw: 'to change your mind',
    before: 'Before you buy', fit: 'Is it for you?', fitYes: 'It is for you if', fitNo: 'It is not for you if',
    inside: 'What is inside', sampleEyebrow: 'Read before you pay', sample: 'An excerpt', planEyebrow: 'How to use it', plan: 'Step by step',
    giftsEyebrow: 'Comes with it', gifts: 'Included', included: 'INCLUDED', by: 'Who makes it', fromChannel: 'From the channel {title}',
    offerEyebrow: 'The offer', offer: 'Everything you get', buy: 'Buy now', buyNote: 'The payment opens on another page.',
    withdrawal: '{days} days to change your mind', withdrawalText: 'Up to {days} days after you receive it, you can ask for your money back without giving a reason. Write to {email}.',
    faqEyebrow: 'Questions', faq: 'Frequently asked questions', closingEyebrow: 'To finish', soldBy: 'Sold by {name}', more: 'Also from this channel', free: 'Free', get: 'Get it', stickyBuy: 'Buy',
  },
  pt: {
    size: 'Tamanho da letra', smaller: 'Diminuir a letra', larger: 'Aumentar a letra',
    buyFor: 'Comprar por {price}', under: '{days} dias para pedir o dinheiro de volta, contados do recebimento',
    page: 'página', pages: 'páginas', price: 'preço', days: '{days} dias', toWithdraw: 'para desistir',
    before: 'Antes de comprar', fit: 'É para você?', fitYes: 'É para você se', fitNo: 'Não é para você se',
    inside: 'O que tem dentro', sampleEyebrow: 'Leia antes de pagar', sample: 'Um trecho', planEyebrow: 'Como usar', plan: 'Passo a passo',
    giftsEyebrow: 'Vem junto', gifts: 'Incluído', included: 'INCLUÍDO', by: 'Quem faz', fromChannel: 'Do canal {title}',
    offerEyebrow: 'A oferta', offer: 'Tudo o que você recebe', buy: 'Comprar agora', buyNote: 'O pagamento abre em outra página.',
    withdrawal: '{days} dias para desistir', withdrawalText: 'Até {days} dias depois de receber, você pode pedir o dinheiro de volta, sem precisar explicar o motivo. Escreva para {email}.',
    faqEyebrow: 'Dúvidas', faq: 'Perguntas frequentes', closingEyebrow: 'Para fechar', soldBy: 'Vendido por {name}', more: 'Também deste canal', free: 'Grátis', get: 'Acessar', stickyBuy: 'Comprar',
  },
  es: {
    size: 'Tamaño de la letra', smaller: 'Letra más pequeña', larger: 'Letra más grande',
    buyFor: 'Comprar por {price}', under: '{days} días para pedir la devolución, contados desde la entrega',
    page: 'página', pages: 'páginas', price: 'precio', days: '{days} días', toWithdraw: 'para desistir',
    before: 'Antes de comprar', fit: '¿Es para ti?', fitYes: 'Es para ti si', fitNo: 'No es para ti si',
    inside: 'Qué trae', sampleEyebrow: 'Lee antes de pagar', sample: 'Un fragmento', planEyebrow: 'Cómo usarlo', plan: 'Paso a paso',
    giftsEyebrow: 'Viene con él', gifts: 'Incluido', included: 'INCLUIDO', by: 'Quién lo hace', fromChannel: 'Del canal {title}',
    offerEyebrow: 'La oferta', offer: 'Todo lo que recibes', buy: 'Comprar ahora', buyNote: 'El pago se abre en otra página.',
    withdrawal: '{days} días para desistir', withdrawalText: 'Hasta {days} días después de recibirlo, puedes pedir la devolución del dinero sin explicar el motivo. Escribe a {email}.',
    faqEyebrow: 'Dudas', faq: 'Preguntas frecuentes', closingEyebrow: 'Para terminar', soldBy: 'Vendido por {name}', more: 'También de este canal', free: 'Gratis', get: 'Acceder', stickyBuy: 'Comprar',
  },
} as const;

type Key = keyof (typeof TEXT)['en'];

/** The words for a BCP-47 tag (pt-BR -> pt); English when the language has no translation here. */
export function salesText(language: string | undefined): (key: Key, values?: Record<string, string | number>) => string {
  const base = (language ?? 'en').toLowerCase().split('-')[0] as keyof typeof TEXT;
  const words = TEXT[base] ?? TEXT.en;
  return (key, values = {}) => fill(words[key], values);
}
