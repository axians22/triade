"""Gera visao/board.html a partir de BOARD.md (colunas = seções ##, cards = itens de lista).

Uso: python3 visao/board.py
"""
import html
import pathlib
import re
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "BOARD.md").read_text(encoding="utf-8")

title = "Board"
columns: list[tuple[str, list[tuple[bool, str]]]] = []
for line in src.splitlines():
    if line.startswith("# "):
        title = line[2:].strip()
    elif line.startswith("## "):
        columns.append((line[3:].strip(), []))
    elif columns and (m := re.match(r"^- (\[( |x)\] )?(.*)$", line)):
        columns[-1][1].append((m.group(2) == "x", m.group(3).strip()))


def inline(text: str) -> str:
    out = html.escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    out = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", out)
    return out


KIND = {"a fazer": "todo", "fazendo": "doing", "feito": "done"}
cols_html = []
for name, cards in columns:
    kind = next((v for k, v in KIND.items() if name.lower().startswith(k)), "block")
    items = "".join(
        f'<li class="card{" ok" if done else ""}">{inline(text)}</li>' for done, text in cards
    ) or '<li class="empty">nada aqui</li>'
    cols_html.append(
        f'<section class="col {kind}" aria-label="{html.escape(name)}">'
        f'<h2>{html.escape(name)} <span class="n">{len(cards)}</span></h2><ul>{items}</ul></section>'
    )

stamp = datetime.now().strftime("%d/%m/%Y %H:%M")
page = f"""<title>Tríade · {html.escape(title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@75..125,600..900&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap">
<style>
:root{{--bg:#f6f7f9;--surface:#fff;--sunken:#eceff3;--fg:#18202b;--muted:#566273;--line:#d5dbe3;--accent:#0b6e8a;--rec:#c2361f;--ok:#1f7a4a;--warn:#9a5a00}}
@media (prefers-color-scheme:dark){{:root{{--bg:#0f141a;--surface:#161d25;--sunken:#1c2530;--fg:#e6ebf1;--muted:#9aa7b6;--line:#2a3542;--accent:#4fc0dd;--rec:#ff7a63;--ok:#6fd39c;--warn:#f0b35c;color-scheme:dark}}}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 "IBM Plex Sans",system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) 32px max(16px,env(safe-area-inset-left,0px))}}
header{{max-width:90rem;margin:0 auto 1.2rem;display:flex;flex-wrap:wrap;align-items:baseline;gap:.4rem 1rem}}
h1{{font:900 clamp(1.8rem,4vw,2.6rem)/1.1 Archivo,system-ui,sans-serif;font-stretch:110%;margin:0}}
.stamp{{font:500 .78rem "IBM Plex Mono",monospace;color:var(--muted)}}
.board{{max-width:90rem;margin:0 auto;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));align-items:start}}
.col{{background:var(--sunken);border:1px solid var(--line);border-radius:12px;padding:.8rem;min-width:0}}
.col h2{{font:700 .8rem "IBM Plex Mono",monospace;letter-spacing:.08em;text-transform:uppercase;margin:0 0 .7rem;display:flex;justify-content:space-between;color:var(--muted)}}
.col.doing h2{{color:var(--accent)}} .col.done h2{{color:var(--ok)}} .col.block h2{{color:var(--rec)}}
.n{{background:var(--surface);border:1px solid var(--line);border-radius:99px;padding:0 .5rem}}
ul{{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}}
.card{{background:var(--surface);border:1px solid var(--line);border-left:3px solid var(--line);border-radius:8px;padding:.55rem .7rem;overflow-wrap:anywhere}}
.doing .card{{border-left-color:var(--accent)}} .done .card{{border-left-color:var(--ok);color:var(--muted)}} .block .card{{border-left-color:var(--rec)}}
.empty{{color:var(--muted);font-size:.85rem;padding:.3rem}}
code{{font:500 .85em "IBM Plex Mono",monospace;background:var(--sunken);padding:0 .3em;border-radius:4px}}
</style>
<header><h1>{html.escape(title)}</h1><span class="stamp">atualizado em {stamp} · fonte: BOARD.md</span></header>
<main class="board">{''.join(cols_html)}</main>
"""
(ROOT / "visao" / "board.html").write_text(page, encoding="utf-8")
print("visao/board.html:", sum(len(c) for _, c in columns), "cards")
