# Ledokol DevKit - Установка

## Требования

* LM Studio 0.3.17 или новее
* Node.js 18 или новее (скачать: https://nodejs.org)
* Модель с поддержкой tool use (Qwen 3, Mistral, Llama 3.1+)



## Быстрая установка (Windows)

1. Скачайте или клонируйте репозиторий
2. Запустите install.bat 
3. Скрипт установит зависимости и покажет конфиг для mcp.json
4. В LM Studio: Integrations, + install, Edit mcp.json, вставьте конфиг, Ctrl+S
5. Developer, Enable Local LLM Service - ON
6. Перезапустите LM Studio

Если install.bat говорит "Node.js not found":

* Скачайте Node.js с https://nodejs.org
* Установите, перезапустите терминал, запустите install.bat снова
* Если плагин показывает "Plugin process exited unexpectedly":
В mcp.json замените "node" на полный путь:
"command": "C:\\Program Files\\nodejs\\node.exe"



## Быстрая установка (macOS / Linux)

1. Скачайте или клонируйте репозиторий
2. Откройте терминал в папке проекта
3. Запустите: bash install.sh
4. Скрипт установит зависимости и покажет конфиг для mcp.json
5. В LM Studio: Integrations, + install, Edit mcp.json, вставьте конфиг, Cmd+S (macOS) / Ctrl+S (Linux)
6. Developer tab, Start Server
7. Перезапустите LM Studio

Если Node.js не установлен:

* macOS: brew install node
* Ubuntu/Debian: sudo apt install nodejs npm
* Или скачайте с https://nodejs.org



## Ручная установка (любая ОС)

1. Откройте терминал в папке проекта
2. Выполните: npm install
3. Добавьте в \~/.lmstudio/mcp.json:

{
"mcpServers": {
"ledokol-devkit": {
"command": "node",
"args": \["/полный/путь/к/ledokol-devkit/index.js"]
}
}
}

4. Перезапустите LM Studio



## Настройка системного промпта

1. Откройте claude-mode.txt или claude-code-mode.txt в любом текстовом редакторе
2. Скопируйте весь текст
3. В LM Studio: Chat, правая панель, поле System Prompt
4. Вставьте текст, выставьте Temperature 0.4
5. Можно сохранить как пресет через Presets dropdown, Save as preset



## Совместимость с Lite версией

Оба проекта можно запускать одновременно. У Lite все тулы имеют
префикс l\_ (команды //lrev, //lsave и т.д.), конфликтов нет.
Память общая - оба пишут в \~/.lmstudio/memory/.

mcp.json для обоих:



{
"mcpServers": {
"ledokol-devkit": {
"command": "node",
"args": \["/путь-до/ledokol-devkit/index.js"]
},
"ledokol-devkit-lite": {
"command": "node",
"args": \["/путь-до/ledokol-devkit-lite/index.js"]
}
}
}



# 

