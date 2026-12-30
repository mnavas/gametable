#!/usr/bin/env python3
"""Writes the website: index.html (English) and es/index.html (Spanish).

    python3 tools/build_site.py

Edit the texts here, never the two files it writes. Pictures: assets/site/.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://mnavas.github.io/gametable/"
REPO = "https://github.com/mnavas/gametable"
DOCS = REPO + "/blob/main/docs/"

T = {
    "title": ("GameTable: your TV is the game table", "GameTable: tu tele es la mesa de juego"),
    "desc": ("Free software that puts D&D and other tabletop RPG maps on your TV. Players join from their phones with no account. For homes, game taverns and clubs, on your own computer.",
             "Programa gratuito que pone los mapas de D&D y otros juegos de rol en tu tele. Los jugadores entran desde su teléfono, sin cuenta. Para casas, tabernas y clubes, en tu propia computadora."),
    "nav": ((("#tavern", "For taverns"), ("#home", "At home"), ("#install", "Install"), ("#free", "Why free")),
            (("#tavern", "Para tabernas"), ("#home", "En casa"), ("#install", "Instalar"), ("#free", "Por qué es gratis"))),
    "dev": ("Developer", "Desarrollador"),
    "h1": ("Your TV is the game&nbsp;table", "Tu tele es la mesa de&nbsp;juego"),
    "lead": ("Lay the TV down, or hang it on the wall. The map appears as the heroes explore it, and each player joins from their phone by scanning a code.",
             "Acuesta la tele o cuélgala en la pared. El mapa aparece a medida que los héroes lo exploran, y cada jugador entra desde su teléfono escaneando un código."),
    "cta": ("Install it free", "Instalar gratis"), "cta2": ("I run a tavern or club", "Tengo una taberna o un club"),
    "facts": (("Free, with no paid version", "No accounts for players", "Runs on your computer", "English and Spanish"),
              ("Gratis, sin versión de pago", "Jugadores sin cuenta", "En tu computadora", "Español e inglés")),
    "cap": ("The TV during a fight: whose turn it is, the last roll, and the code to join.",
            "La tele durante un combate: de quién es el turno, la última tirada y el código para entrar."),
    "tav_h": ("A tavern where every table has a game", "Una taberna donde cada mesa tiene partida"),
    "tav_p": ("Turn on tavern mode and nothing starts without you. You decide who runs games in your place, and at which table.",
              "Activa el modo taberna y nada empieza sin ti. Tú decides quién dirige partidas en tu local y en qué mesa."),
    "steps": ((("A DM asks for an account", "You see who it is and approve it. You can also pause it any day."),
               ("They ask for a table", "A private table for their own party, or one open to anybody. You pick which table and accept with one tap."),
               ("People sit down", "Open tables show on the TV by the door. Someone scans the code, picks a hero and plays."),
               ("You close it", "And you keep a list of the tables each DM ran, so you can settle things your way.")),
              (("Un DM pide una cuenta", "Ves quién es y la apruebas. También puedes ponerla en pausa cualquier día."),
               ("Pide una mesa", "Privada para su propio grupo, o abierta a cualquiera. Tú eliges qué mesa y aceptas con un toque."),
               ("La gente se sienta", "Las mesas abiertas salen en la tele de la entrada. Alguien escanea el código, elige un héroe y juega."),
               ("Tú la cierras", "Y te queda la lista de mesas que dirigió cada DM, para que arregles cuentas a tu manera."))),
    "tav_note": ("You also see who stopped coming and how much space each DM takes, and you set the limit. DMs you trust can skip the asking. GameTable handles no money: what you charge, if anything, is between you and them.",
                 "También ves quién dejó de venir y cuánto espacio ocupa cada DM, y tú pones el límite. Los DM de confianza pueden saltarse el permiso. GameTable no maneja dinero: lo que cobres, si cobras, queda entre ustedes."),
    "cap_board": ("Tonight's tables, for the TV by the door", "Las mesas de hoy, para la tele de la entrada"),
    "cap_house": ("Who is asking, on the owner's phone", "Quién pide, en el teléfono del dueño"),
    "home_h": ("At home, open it and play", "En casa, abrir y jugar"),
    "home_p": ("No approvals and nothing to set up. A ready adventure is included, with its map, monsters, notes and four heroes.",
               "Sin permisos y sin nada que configurar. Viene una aventura lista, con su mapa, monstruos, notas y cuatro héroes."),
    "feats": ((("📺", "The TV shows only what they found", "Everything explored, one area, or squares exactly one inch wide for your miniatures. Check it with a ruler."),
               ("📱", "Phones instead of paper", "Each player has their hero, their dice, their turn and their loot. No app to install."),
               ("🌫", "Secrets stay with the DM", "Hidden monsters and their stats are never sent to the players. You uncover the map by dragging."),
               ("⚔", "Fights keep moving", "Turn order, health, conditions, and “Your turn!” on the right phone."),
               ("🖼", "Use the maps you have", "Drop in a picture and draw a box over a few squares: the grid lines up."),
               ("🎲", "Your system", "There are no rules built in. Any dice, any stat block, any game.")),
              (("📺", "La tele muestra solo lo que descubrieron", "Todo lo explorado, una zona, o cuadros de una pulgada exacta para tus miniaturas. Compruébalo con una regla."),
               ("📱", "Teléfonos en vez de papel", "Cada jugador tiene su héroe, sus dados, su turno y su botín. Sin instalar ninguna app."),
               ("🌫", "Los secretos se quedan con el DM", "Los monstruos ocultos y sus datos nunca se envían a los jugadores. Descubres el mapa arrastrando."),
               ("⚔", "Los combates no se frenan", "Orden de turnos, salud, estados y “¡Tu turno!” en el teléfono correcto."),
               ("🖼", "Usa los mapas que ya tienes", "Suelta una imagen y dibuja un recuadro sobre unos cuadros: la cuadrícula encaja."),
               ("🎲", "Tu sistema", "No trae reglas incluidas. Cualquier dado, cualquier ficha, cualquier juego."))),
    "cap_dm": ("The DM sees everything, on a laptop or a tablet", "El DM lo ve todo, en una laptop o una tableta"),
    "cap_player": ("The player's phone", "El teléfono del jugador"),
    "need_h": ("What you need", "Qué necesitas"),
    "need": (("A computer that stays on while you play: Windows, Mac or Linux.",
              "A TV or projector. The surest way is an HDMI cable from a computer; the browser built into some TVs is too old.",
              "Everyone on the same Wi-Fi. For DMs to prepare from home, they use their own GameTable and bring the adventure as a file."),
             ("Una computadora que quede encendida mientras juegan: Windows, Mac o Linux.",
              "Una tele o un proyector. Lo más seguro es un cable HDMI desde una computadora; el navegador de algunas teles es muy antiguo.",
              "Todos en el mismo Wi-Fi. Para preparar desde casa, cada DM usa su propio GameTable y lleva la aventura en un archivo.")),
    "ins_h": ("Install it", "Instálalo"),
    "ins_p": ("The first time downloads a few GB. The first account runs the place.", "La primera vez descarga unos GB. La primera cuenta es la que manda."),
    "docker": ("Install <a href='https://www.docker.com/products/docker-desktop/'>Docker Desktop</a> and open it once.",
               "Instala <a href='https://www.docker.com/products/docker-desktop/'>Docker Desktop</a> y ábrelo una vez."),
    "win": (("<a class='btn small' href='{zip}'>Download for Windows</a>",
             "Right-click the file, choose <b>Extract All</b>, and put the folder where it can stay.",
             "Double-click <b>install.bat</b>. If Windows says it protected your PC, click <b>More info</b>, then <b>Run anyway</b>."),
            ("<a class='btn small' href='{zip}'>Descargar para Windows</a>",
             "Clic derecho en el archivo, elige <b>Extraer todo</b> y pon la carpeta donde pueda quedarse.",
             "Doble clic en <b>install.bat</b>. Si Windows dice que protegió tu PC, haz clic en <b>Más información</b> y luego en <b>Ejecutar de todas formas</b>.")),
    "mac": ("Open <b>Terminal</b> (press ⌘ Space and type its name), paste this and press Return:",
            "Abre <b>Terminal</b> (pulsa ⌘ Espacio y escribe su nombre), pega esto y pulsa Intro:"),
    "linux": ("In a terminal (it offers to install Docker):", "En una terminal (ofrece instalar Docker):"),
    "copy": ("Copy", "Copiar"), "copied": ("Copied", "Copiado"),
    "after": ("<b>Later:</b> in the same folder, <code>./gametable start</code>, <code>stop</code>, <code>backup</code> and <code>update</code>. On Windows, type <code>cmd</code> in the folder's address bar and leave out the <code>./</code>. All the details are in the <a href='{docs}installation.md'>installation guide</a>.",
              "<b>Después:</b> en la misma carpeta, <code>./gametable start</code>, <code>stop</code>, <code>backup</code> y <code>update</code>. En Windows, escribe <code>cmd</code> en la barra de direcciones de la carpeta y quita el <code>./</code>. Los detalles están en la <a href='{docs}installation.md'>guía de instalación</a> (en inglés)."),
    "free_h": ("Free, all of it", "Gratis, sin letra pequeña"),
    "free_p": ("Too many tools for the table come with a monthly bill. I wanted one that doesn't. GameTable has no paid version, no subscription and no locked features, for a family at home or a tavern with ten tables. The code is open: it's yours to use, change and share.",
               "Demasiadas herramientas para la mesa llegan con una cuota mensual. Quería una que no. GameTable no tiene versión de pago, suscripción ni funciones bloqueadas, sea para una familia en casa o una taberna con diez mesas. El código es abierto: puedes usarlo, cambiarlo y compartirlo."),
    "ways_h": ("How to help it along", "Cómo ayudar"),
    "ways": ((("Play it and tell me", "What worked, what got in the way. <a href='{repo}/issues'>Open an issue</a> or <a href='mailto:warionv@gmail.com?subject=GameTable'>write to me</a>."),
              ("Tell your tavern", "Show it to the place where you play, or to the friend who always runs the game."),
              ("Add something", "An adventure, a correction, some code. <a href='{repo}/blob/main/CONTRIBUTING.md'>Here's how</a>."),
              ("Chip in", "Only if you feel like it. Nothing is unlocked by paying.")),
             (("Juega y cuéntame", "Qué funcionó y qué estorbó. <a href='{repo}/issues'>Abre un reporte</a> o <a href='mailto:warionv@gmail.com?subject=GameTable'>escríbeme</a>."),
              ("Cuéntale a tu taberna", "Muéstralo en el local donde juegas, o a quien siempre dirige la partida."),
              ("Agrega algo", "Una aventura, una corrección, código. <a href='{repo}/blob/main/CONTRIBUTING.md'>Aquí se explica cómo</a> (en inglés)."),
              ("Aporta", "Solo si te nace. Pagar no desbloquea nada."))),
    "hand": ("Run a tavern or club and would rather not install it yourself? I can set it up, host it or help when something fails. <a href='mailto:warionv@gmail.com?subject=GameTable'>Write to me</a>.",
             "¿Tienes una taberna o un club y prefieres no instalarlo tú? Puedo instalarlo, alojarlo o ayudarte cuando algo falle. <a href='mailto:warionv@gmail.com?subject=GameTable'>Escríbeme</a>."),
    "foot": (("House and TV guide", "house-guide.md"), ("DM guide", "dm-guide.md"), ("Player guide", "player-guide.md")),
    "foot_es": (("Guía de la casa y la tele", "es/guia-de-la-casa.md"), ("Guía del DM (inglés)", "dm-guide.md"), ("Guía del jugador (inglés)", "player-guide.md")),
    "lic": ("MIT license. The included adventure is CC BY 4.0 and compatible with fifth edition.",
            "Licencia MIT. La aventura incluida es CC BY 4.0 y compatible con quinta edición."),
    "alt_tv": ("A TV showing a cave map with four heroes and three giant rats, the turn order on top and a dice roll in the corner",
               "Una tele con el mapa de una cueva, cuatro héroes y tres ratas gigantes, el orden de turnos arriba y una tirada en la esquina"),
}

CSS = """
*,*::before,*::after{box-sizing:border-box}body,h1,h2,h3,p,ol,ul,figure{margin:0;padding:0}
:root{--bg:#121118;--card:#1c1b25;--line:#33313f;--text:#f3f1ec;--soft:#b9b5c4;--gold:#f0b429;--ink:#15141c}
html{scroll-behavior:smooth;scroll-padding-top:76px}@media(max-width:760px){html{scroll-padding-top:136px}}
body{font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text)}
a{color:var(--gold)}.wrap{max-width:1120px;margin:0 auto;padding:0 22px}
h1,h2{font-family:Georgia,"Iowan Old Style","Times New Roman",serif;line-height:1.12;font-weight:700;text-wrap:balance}
h1{font-size:clamp(38px,6.4vw,72px)}h2{font-size:clamp(29px,4vw,44px)}h3{font-size:18px;line-height:1.35}
header{position:sticky;top:0;z-index:5;background:#121118ee;border-bottom:1px solid var(--line)}
header .wrap{display:flex;align-items:center;gap:6px 22px;min-height:62px;flex-wrap:wrap;padding-top:8px;padding-bottom:8px}
header a{color:var(--text);text-decoration:none;font-size:15px;padding:5px 0}header a:hover{color:var(--gold)}
.brand{font-weight:750;font-size:18px!important;margin-right:auto;display:flex;align-items:center;gap:9px}
.lang{border:1px solid var(--line);border-radius:8px;padding:4px 11px!important}
.btn{display:inline-block;background:var(--gold);color:var(--ink)!important;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:12px;border:0;font-size:17px;cursor:pointer}
.btn:hover{filter:brightness(1.08)}.btn.ghost{background:transparent;color:var(--text)!important;box-shadow:inset 0 0 0 1.5px #5b5868}.btn.small{padding:9px 16px;font-size:15px}
:focus-visible{outline:3px solid var(--gold);outline-offset:3px;border-radius:6px}
.hero{padding:clamp(44px,7vw,86px) 0 0;text-align:center}.hero .lead{max-width:680px;margin:20px auto 28px;font-size:clamp(18px,2vw,21px);color:var(--soft)}
.go{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}.facts{list-style:none;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 26px;margin:26px 0 40px;color:var(--soft);font-size:15px}
.facts li::before{content:"✓ ";color:var(--gold);font-weight:700}
.tv{max-width:980px;margin:0 auto;padding:14px 14px 18px;background:#050507;border-radius:18px;box-shadow:0 0 0 1px var(--line),0 40px 120px -30px #6366f166}
img{display:block;width:100%;height:auto}.tv img{border-radius:6px}figcaption{color:var(--soft);font-size:15px;margin-top:12px;text-align:center}
section{padding:clamp(64px,9vw,112px) 0 0}section>.wrap>p{max-width:680px;margin-top:14px;color:var(--soft);font-size:18.5px}
.two{display:grid;grid-template-columns:minmax(0,2.7fr) minmax(0,1fr);gap:26px;align-items:center;margin-top:38px}
.two img{border-radius:14px;box-shadow:0 0 0 1px var(--line)}.phone img{border-radius:26px}.phone{max-width:290px;width:100%;margin:0 auto}
.steps{list-style:none;counter-reset:s;display:grid;grid-template-columns:repeat(auto-fit,minmax(225px,1fr));gap:26px;margin-top:38px}
.steps li{counter-increment:s;border-top:2px solid var(--gold);padding-top:14px}.steps h3::before{content:counter(s) ". ";color:var(--gold)}
.steps p,.feats p{color:var(--soft);margin-top:6px;font-size:16px}
section>.wrap>p.note{font-size:16px;margin-top:30px}
.feats{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:30px 34px;margin-top:44px}.feats.ways{grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin:18px 0 30px}.feats i{font-style:normal;font-size:25px}
.need{margin:22px 0 0 20px;max-width:740px;color:var(--soft)}.need li{margin-top:9px;padding-left:5px}
.os{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px;margin-top:32px}.os>div{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;min-width:0;font-size:16px}
.os ol{margin:14px 0 0 20px}.os li{margin-bottom:11px;padding-left:4px}
pre{background:#0a0a0e;border:1px solid var(--line);border-radius:10px;padding:13px;margin-top:9px;font:13px/1.6 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.copy{margin-top:7px;background:#34323f;color:var(--text);border:0;border-radius:8px;padding:8px 16px;font:600 14px system-ui,sans-serif;cursor:pointer}
code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em;background:#25232e;padding:1px 6px;border-radius:5px}

.give{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
details{margin-top:14px;color:var(--soft)}details img{width:220px;margin-top:12px;border-radius:12px;background:#fff;padding:8px}summary{cursor:pointer}
footer{margin-top:clamp(64px,9vw,112px);border-top:1px solid var(--line);padding:30px 0 46px;color:var(--soft);font-size:15px}footer nav{display:flex;flex-wrap:wrap;gap:6px 22px;margin-bottom:12px}
@media(max-width:760px){.two{grid-template-columns:1fr}header a:not(.brand):not(.lang){font-size:14px}header .brand{width:calc(100% - 110px)}header .wrap{gap:2px 16px}header .lang{order:0}header .nav{order:1}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
"""

LOGO = '<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><path fill="#6366f1" d="M16 1.5 28.6 8.7v14.6L16 30.5 3.4 23.3V8.7z"/><path fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" d="M16 8l8 13.5H8z"/></svg>'


def page(i: int) -> str:
    lang = ("en", "es")[i]
    root = ("", "../")[i]
    t = {k: v[i] for k, v in T.items() if k not in ("foot", "foot_es")}
    foot = T["foot"] if i == 0 else T["foot_es"]

    def pic(name, alt, w, h, lazy=True):
        return (f'<img src="{root}assets/site/{name}-{lang}.jpg" alt="{alt}" width="{w}" height="{h}"'
                + (' loading="lazy"' if lazy else "") + ">")

    def fig(name, cap, w, h, cls=""):
        return f'<figure class="{cls}">{pic(name, cap, w, h)}<figcaption>{cap}</figcaption></figure>'

    cmd = lambda c: f'<pre>{c}</pre><button class="copy" type="button" data-done="{t["copied"]}">{t["copy"]}</button>'  # noqa: E731
    mac = "curl -fsSL https://github.com/mnavas/gametable/archive/main.tar.gz | tar xz &amp;&amp; cd gametable-main &amp;&amp; ./gametable install"
    linux = "git clone https://github.com/mnavas/gametable.git\ncd gametable\n./gametable install"
    win = "".join(f"<li>{x.format(zip=REPO + '/archive/refs/heads/main.zip')}</li>" for x in t["win"])
    other = ("Español", "es/") if i == 0 else ("English", "../")
    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t["title"]}</title>
<meta name="description" content="{t["desc"]}">
<link rel="canonical" href="{SITE}{("", "es/")[i]}">
<link rel="alternate" hreflang="en" href="{SITE}"><link rel="alternate" hreflang="es" href="{SITE}es/"><link rel="alternate" hreflang="x-default" href="{SITE}">
<meta property="og:type" content="website"><meta property="og:title" content="{t["title"]}"><meta property="og:description" content="{t["desc"]}"><meta property="og:image" content="{SITE}assets/site/tv-{lang}.jpg"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#121118">
<link rel="icon" href="{root}web/app/icon.svg" type="image/svg+xml">
<style>{CSS}</style>
</head>
<body>
<header><div class="wrap">
<a class="brand" href="#">{LOGO} GameTable</a>
{"".join(f'<a class="nav" href="{h}">{x}</a>' for h, x in t["nav"])}
<a class="nav" href="https://mnavas.github.io/">{t["dev"]}</a><a class="nav" href="{REPO}">GitHub</a>
<a class="lang" href="{other[1]}" hreflang="{("es", "en")[i]}" lang="{("es", "en")[i]}">{other[0]}</a>
</div></header>
<main>
<div class="hero"><div class="wrap">
<h1>{t["h1"]}</h1>
<p class="lead">{t["lead"]}</p>
<div class="go"><a class="btn" href="#install">{t["cta"]}</a><a class="btn ghost" href="#tavern">{t["cta2"]}</a></div>
<ul class="facts">{"".join(f"<li>{x}</li>" for x in t["facts"])}</ul>
<figure><div class="tv">{pic("tv", t["alt_tv"], 1280, 720, False)}</div><figcaption>{t["cap"]}</figcaption></figure>
</div></div>

<section id="tavern"><div class="wrap">
<h2>{t["tav_h"]}</h2><p>{t["tav_p"]}</p>
<ol class="steps">{"".join(f"<li><h3>{a}</h3><p>{b}</p></li>" for a, b in t["steps"])}</ol>
<div class="two">{fig("tonight", t["cap_board"], 1280, 520)}{fig("house", t["cap_house"], 780, 1600, "phone")}</div>
<p class="note">{t["tav_note"]}</p>
</div></section>

<section id="home"><div class="wrap">
<h2>{t["home_h"]}</h2><p>{t["home_p"]}</p>
<div class="feats">{"".join(f"<div><i aria-hidden='true'>{e}</i><h3>{a}</h3><p>{b}</p></div>" for e, a, b in t["feats"])}</div>
<div class="two">{fig("dm", t["cap_dm"], 1180, 820)}{fig("player", t["cap_player"], 780, 1600, "phone")}</div>
</div></section>

<section id="install"><div class="wrap">
<h2>{t["ins_h"]}</h2><p>{t["ins_p"]}</p>
<div class="os">
<div><h3>Windows 10 / 11</h3><ol><li>{t["docker"]}</li>{win}</ol></div>
<div><h3>Mac</h3><ol><li>{t["docker"]}</li><li>{t["mac"]}{cmd(mac)}</li></ol></div>
<div><h3>Linux</h3><ol><li>{t["linux"]}{cmd(linux)}</li></ol></div>
</div>
<p class="note">{t["after"].format(docs=DOCS)}</p>
<h3 style="margin-top:34px">{t["need_h"]}</h3><ul class="need">{"".join(f"<li>{x}</li>" for x in t["need"])}</ul>
</div></section>

<section id="free"><div class="wrap">
<h2>{t["free_h"]}</h2><p>{t["free_p"]}</p>
<h3 id="support" style="margin-top:40px">{t["ways_h"]}</h3>
<div class="feats ways">{"".join(f"<div><h3>{a}</h3><p>{b.format(repo=REPO)}</p></div>" for a, b in t["ways"])}</div>
<div class="give"><a class="btn ghost small" href="https://github.com/sponsors/mnavas">♥ GitHub Sponsors</a><a class="btn ghost small" href="https://paypal.me/warionv">PayPal</a></div>
<details><summary>De Una · Banco Pichincha (Ecuador)</summary><img src="{root}assets/deuna-qr.png" alt="QR De Una, Banco Pichincha" loading="lazy"></details>
<p class="note" id="help">{t["hand"]}</p>
</div></section>
</main>
<footer><div class="wrap">
<nav>{"".join(f'<a href="{DOCS}{h}">{x}</a>' for x, h in foot)}<a href="{REPO}/blob/main/CHANGELOG.md">Changelog</a><a href="{REPO}/issues">Issues</a></nav>
<p>{t["lic"]}</p>
</div></footer>
<script>document.querySelectorAll('.copy').forEach(b=>b.addEventListener('click',()=>navigator.clipboard.writeText(b.previousElementSibling.textContent).then(()=>{{const x=b.textContent;b.textContent=b.dataset.done;setTimeout(()=>b.textContent=x,1600)}})))</script>
</body>
</html>
"""


for n, out in enumerate((ROOT / "index.html", ROOT / "es" / "index.html")):
    out.parent.mkdir(exist_ok=True)
    out.write_text(page(n), encoding="utf-8")
    print(out.relative_to(ROOT))
