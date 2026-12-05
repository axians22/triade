# Investigação · vídeo de 04/12 11:20 falho no render

## Sintoma
"The video factory failed to render the video." Passo RENDER, 5 tentativas entre 14:20 e 14:35 UTC, última mensagem: `audio: failed to synthesize audio; verify the selected voice and TTS connectivity`.

## Hipóteses e testes (05/12, 13:14 UTC)
| Hipótese | Teste | Resultado |
|---|---|---|
| A voz do canal é inválida | frase de teste com `pt-BR-AntonioNeural`, 5 vezes na fábrica | descartada: 5 de 5 |
| O roteiro quebra a síntese | o mesmo roteiro (1006 caracteres), mesma voz, com a função da fábrica, 2 vezes | descartada: 2 de 2, áudio gerado |
| Falha passageira do Edge TTS ou da rede | as duas acima, no dia seguinte | compatível, não provada |

## Causa
**Não reproduzida.** O que sobra é uma indisponibilidade passageira do serviço de voz (Edge TTS, da Microsoft) ou da rede até ele, durante os cerca de 15 minutos das tentativas. Os logs da fábrica daquele horário se perderam quando o container foi recriado, então não dá para distinguir as duas.

## Correção
Nenhuma no código. **Retry** no vídeo refaz o render; ao final ele sobe como privado no YouTube.

## Possível melhoria (não feita)
Espaçar mais as tentativas do render, para uma indisponibilidade de 15 minutos não encerrar o vídeo.
