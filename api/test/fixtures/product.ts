import type { ProductInput } from '../../src/channels/channel-product.js';

/** A product that can sell: a payment link and an identified seller. */
export function validProduct(over: Partial<ProductInput> = {}): ProductInput {
  return {
    title: 'Riqueza sem sorte',
    kicker: '8 ideias',
    headline: 'Construir riqueza sem depender da sorte',
    subtitle: 'Um guia rápido de ler, para quem quer organizar melhor o que já ganha.',
    format: 'Guia prático em PDF',
    pages: 64,
    price: 'R$ 24',
    withdrawalDays: 7,
    paymentUrl: 'https://pay.example.com/riqueza',
    fitYes: ['Você quer um plano simples.'],
    fitNo: ['Você procura dica de ação.'],
    chapters: [
      { title: 'Sorte não é plano', summary: 'Por que esperar o prêmio custa caro.' },
      { title: 'Sobra primeiro, gasto depois', summary: 'Como separar uma parte no dia em que o dinheiro entra.' },
    ],
    sample: { title: 'Sobra primeiro, gasto depois', text: 'A maioria das pessoas guarda o que sobra.\n\nInverta a ordem.' },
    plan: [{ label: 'Semana 1', title: 'Enxergar', text: 'Ideias 1 e 2.' }],
    gifts: [{ title: 'Planilha da sobra', description: 'Uma planilha de uma aba.' }],
    faq: [{ question: 'Como recebo?', answer: 'Você recebe o link para baixar.' }],
    closing: 'Sorte ajuda. Plano não depende dela.',
    legalNotice: 'Conteúdo educativo. Não é recomendação de investimento.',
    seller: { name: 'Fulano de Tal', taxId: '00.000.000/0001-00', address: 'Rua Exemplo, 100, Cidade, UF', email: 'contato@example.com' },
    ...over,
  };
}
