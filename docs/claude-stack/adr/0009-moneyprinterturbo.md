# 0009. Integração com o MoneyPrinterTurbo
Status: aceita | Data: 2026-11-29

## Contexto
O MoneyPrinterTurbo monta o vídeo; a Tríade escreve o roteiro (seguindo o norte) e publica.

## Opções consideradas
1) Container próprio chamado pela API REST dele. 2) Importar o código Python como biblioteca. 3) Deixar ele escrever o roteiro.

## Decisão
Container `factory` com o MoneyPrinterTurbo **v1.3.11** (23/11/2026, MIT), versão fixa, API FastAPI na porta 8080, só na rede interna. A Tríade manda roteiro (`video_script`) e termos de busca (`video_terms`) prontos, então ele não precisa de chave de IA; precisa só da chave gratuita da Pexels. A Tríade cria a tarefa e consulta o estado até o MP4, que vai para um volume compartilhado. Antes de usar: `/verificar-skill` no repositório.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: atualizar o MoneyPrinterTurbo sem tocar na Tríade. Fica mais difícil: depender do formato da API dele (protegido por uma interface `VideoFactory` e testes de contrato).

## Fontes (URL e data de acesso, se houve pesquisa)
github.com/harry0703/MoneyPrinterTurbo (README e releases), acessado em 29/11/2026.
