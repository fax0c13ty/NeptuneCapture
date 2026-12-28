<p align="center"><img src="public/icon/128.png" width="82" alt=""></p>
<h1 align="center">Neptune Capture</h1>
<p align="center"><strong>From a live page to an AI-ready design brief.</strong></p>
<p align="center">Chrome MV3 &nbsp; / &nbsp; WXT + React + TypeScript &nbsp; / &nbsp; English & Русский</p>
<p align="center"><a href="#install">Install</a> · <a href="#workflow">Workflow</a> · <a href="#privacy">Privacy</a> · <a href="#ru">На русском</a></p>

![Global DNA in English: page palette, typography and Markdown preview](docs/global.png)

Neptune Capture reads the active tab when you click its toolbar icon. Pick the components that matter and paste one Markdown brief into Cursor, Claude, v0 or Bolt. No account or API key required.

## Install

Use Node.js 22.12+ and npm. From the project root:

```sh
npm ci
npm run build
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select `dist/chrome-mv3`. Pin **Neptune Capture** to the toolbar.

## Workflow

| Mode | What you get |
| --- | --- |
| **Global DNA** | Area-weighted colors, typography, CSS variables, radii, shadows, spacing and a section map. Refresh after changing the page. |
| **Sniper Mode** | Click to capture semantic HTML, inline SVG, dimensions, computed CSS, pseudo-elements and accessible interaction rules. Press `Esc` to pause or resume. |

![Sniper Mode in English: dark HUD with two captures and a highlighted paragraph](docs/sniper.png)

Drag the dotted header to move the panel. **EN** or **RU** shows the current language. Click it to switch. The moon or sun changes the theme. **Copy for AI** copies the Markdown shown in the preview. The brief stays in English; captured page text is not translated.

## Privacy

Analysis runs locally. The extension uses `activeTab` and `scripting` for on-demand inspection, `storage` for the language preference and `clipboardWrite` for export. Closing the panel discards the selection. Review the preview before sharing: visible page text can include private information.

Chrome blocks injection on protected pages. Cross-origin stylesheets can hide CSS rules; closed shadow roots and iframe contents are not inspected. The brief describes observed styles, not original application code or video assets.

## Development

```sh
npm run dev                       # WXT development session
npm run build                     # strict type check + production build
npx playwright install chromium    # once, for browser testing
npm test                          # test the built extension
```

---

<a id="ru"></a>
## На русском

**Neptune Capture** собирает дизайн-систему открытой страницы и выбранные компоненты в один Markdown-промпт. Данные обрабатываются локально, без регистрации и API-ключей.

1. В корне проекта выполни `npm ci`, затем `npm run build`.
2. Открой `chrome://extensions`, включи **Режим разработчика** и через **Загрузить распакованное расширение** выбери `dist/chrome-mv3`.
3. Нажми иконку на панели Chrome. В **Global DNA** проверь палитру, шрифты и структуру страницы. Кнопка **EN** или **RU** показывает текущий язык. Нажми её, чтобы сменить язык.
4. В **Sniper Mode** кликай по элементам. `Esc` ставит выбор на паузу и возобновляет его. Панель можно перетащить за шапку.
5. Проверь предпросмотр и нажми **Копировать для AI**. Промпт остаётся на английском, текст страницы сохраняется на исходном языке.

Сохраняется только язык интерфейса. При закрытии панели список очищается. Перед отправкой в AI проверь, нет ли в тексте личных данных. На защищённых страницах Chrome расширение недоступно, а стили с внешних доменов могут скрывать правила взаимодействия.
