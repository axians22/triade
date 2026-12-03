import { type ChapterAnswer, type EbookChapter, type EbookGift, type EbookOutline, toChapter } from '../../src/ebook/ebook.domain.js';

const paragraph = (n: number) =>
  `Parágrafo ${n}: a maioria das pessoas guarda o que sobra, e quase nunca sobra, porque o gasto cresce até encostar no que entra. Inverter a ordem muda o resultado: uma parte sai no dia do pagamento, antes de qualquer outra conta, e o resto do mês se ajusta ao que ficou.`;

/** A plan of the book as the AI answers it. */
export function validOutline(chapters = 3): EbookOutline {
  return {
    title: 'Riqueza sem sorte',
    unit: 'ideias',
    headline: 'Como organizar o que você ganha sem depender da sorte',
    subtitle: 'Para quem trabalha, recebe e não sabe para onde o dinheiro foi.',
    intro: ['Este livro reúne ideias simples sobre ganhar, guardar e ter. Leia um capítulo por dia e faça o exercício antes de seguir.'],
    chapters: Array.from({ length: chapters }, (_, i) => ({ title: `Ideia número ${i + 1}`, summary: `O que a ideia ${i + 1} explica, em uma frase.` })),
    fitYes: ['Você quer um plano simples.', 'Você prefere ler dez minutos por dia.'],
    fitNo: ['Você procura dica de investimento.'],
    plan: [{ label: 'Semana 1', title: 'Enxergar', text: 'Ideias 1 a 3.' }],
    gifts: [
      { title: 'Trinta lembretes', description: 'Uma frase curta por dia para manter o ritmo.', kind: 'list' },
      { title: 'Folha da sobra', description: 'Uma tabela para anotar o que entra e o que sai.', kind: 'worksheet' },
    ],
    faq: [
      { question: 'Vou ficar rico lendo isso?', answer: 'Não prometemos isso. O resultado depende de você e de tempo.' },
      { question: 'É recomendação de investimento?', answer: 'Não. O conteúdo é educativo.' },
    ],
    closing: 'Sorte ajuda. Plano não depende dela.',
  };
}

export function validChapter(): EbookChapter {
  return toChapter(validChapterAnswer());
}

/** A chapter as the AI answers it. */
export function validChapterAnswer(): ChapterAnswer {
  return { situation: paragraph(1), idea: paragraph(2), explanation: paragraph(3), example: paragraph(4), caution: paragraph(5), exercise: 'Escolha um valor pequeno e agende hoje a transferência para o dia do seu pagamento.' };
}

export function validGift(kind: 'list' | 'worksheet'): EbookGift {
  return kind === 'list'
    ? { intro: 'Leia uma frase por dia, de manhã.', items: Array.from({ length: 30 }, (_, i) => `Dia ${i + 1}: separe a sua parte antes de gastar.`), columns: [] }
    : { intro: 'Preencha uma linha por dia, à mão.', items: [], columns: ['Dia', 'Entrou', 'Saiu', 'Ficou'] };
}
