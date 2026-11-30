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

## Verificação de segurança (/verificar-skill, 29/11/2026)

Veredito: **instalar com restrições**. Origem `github.com/harry0703/MoneyPrinterTurbo`, tag `v1.3.11`, commit `3482168e8958a73c48656634c750a5ce459224df`, MIT. Relatório da varredura: `claude-stack/relatorios/skills/moneyprinterturbo-20261129-202240-2026-11-29-2023.md` (42 críticos, 48 altos: todos falsos positivos lidos — `exec(compile())` só em `test/`, caracteres RLM/LRM legítimos das legendas RTL, `curl | bash` só no `Dockerfile.claude`, instrução "não pedir confirmação" só em `docs/skill/`).

Restrições obrigatórias no container `factory`:

1. Rodar **só a API** (`python3 main.py`, porta 8080). Nunca a webui Streamlit, que consulta `api.github.com` para avisar de versão nova.
2. Build com `DOCKER_BUILD_MIRROR=default` e `PIP_USE_OFFICIAL=1`. O padrão do Dockerfile baixa os pacotes de espelhos aliyun/tsinghua.
3. Build a partir da tag `v1.3.11`, conferindo o SHA do commit; sem `test/`, `docs/skill/`, `webui/` e `Dockerfile.claude` no contexto, quando possível.
4. `app.api_key` configurado no `config.toml`, com o mesmo segredo que a API da Tríade usa (`FACTORY_API_KEY`).
5. Nenhuma chave de LLM: a Tríade sempre manda `video_script` e `video_terms` preenchidos. Nesse caso o código do MoneyPrinterTurbo pula `llm.generate_script` e `llm.generate_terms` (`app/services/task.py:371-417`).
6. Só a chave da Pexels (e da Pixabay, opcional).
7. Rede interna do compose, sem porta pública (em dev, no máximo `127.0.0.1:8191`), `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`. A imagem roda como root por padrão; não montar nada além do volume de vídeos.

Não verificado: as dependências Python baixadas do PyPI no build, o conteúdo inteiro de `app/services` (varrido; lidos só os pontos de entrada, a API, a geração de roteiro e termos e a proteção de caminho do download) e o comportamento em execução.
