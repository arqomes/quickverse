@echo off
chcp 65001 >nul
echo ========================================
echo  Estudo Bíblico Assistido - Setup
echo  Reorganização Automática v2.0
echo ========================================
echo.

REM Verificar se Node.js está instalado
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ❌ ERRO: Node.js não está instalado!
    echo.
    echo Por favor, instale o Node.js primeiro:
    echo https://nodejs.org
    echo.
    pause
    exit /b 1
)

echo ✅ Node.js detectado
node --version
echo.

REM Criar backup
echo 📦 Criando backup do projeto antigo...
if exist "config.js" (
    if not exist "backup-antigo" mkdir "backup-antigo"
    copy "main.js" "backup-antigo\" >nul 2>nul
    copy "config.js" "backup-antigo\" >nul 2>nul
    echo ✅ Backup criado em: backup-antigo\
) else (
    echo ⚠️  Arquivos antigos não encontrados (talvez já migrado?)
)
echo.

REM Criar estrutura de pastas
echo 📁 Criando estrutura de pastas...

if not exist "src" mkdir "src"
if not exist "src\config" mkdir "src\config"
if not exist "src\database" mkdir "src\database"
if not exist "src\modules" mkdir "src\modules"
if not exist "src\modules\modulo1" mkdir "src\modules\modulo1"
if not exist "src\shared" mkdir "src\shared"
if not exist "src\shared\utils" mkdir "src\shared\utils"
if not exist "src\shared\styles" mkdir "src\shared\styles"
if not exist "src\preload" mkdir "src\preload"
if not exist "database" mkdir "database"
if not exist "assets" mkdir "assets"

echo ✅ Estrutura de pastas criada
echo.

REM Mover banco de dados
echo 💾 Movendo banco de dados...
if exist "biblia.db" (
    if not exist "database\biblia.db" (
        move "biblia.db" "database\" >nul
        echo ✅ biblia.db movido para database\
    ) else (
        echo ⚠️  biblia.db já está em database\
    )
) else (
    if not exist "database\biblia.db" (
        echo ❌ ERRO: biblia.db não encontrado!
        echo    Por favor, coloque o arquivo biblia.db na raiz do projeto
        pause
        exit /b 1
    ) else (
        echo ✅ biblia.db já está em database\
    )
)
echo.

REM Instalar dependências
echo 📦 Instalando dependências...
echo    (Isso pode levar alguns minutos)
echo.
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo ❌ ERRO ao instalar dependências
    echo    Verifique sua conexão com a internet
    pause
    exit /b 1
)
echo.
echo ✅ Dependências instaladas com sucesso
echo.

REM Verificar arquivos essenciais
echo 🔍 Verificando arquivos...

set MISSING=0

if not exist "src\main.js" (
    echo ❌ Faltando: src\main.js
    set MISSING=1
)

if not exist "src\config\config.js" (
    echo ❌ Faltando: src\config\config.js
    set MISSING=1
)

if not exist "src\modules\modulo1\modulo1.html" (
    echo ❌ Faltando: src\modules\modulo1\modulo1.html
    set MISSING=1
)

if not exist "database\biblia.db" (
    echo ❌ Faltando: database\biblia.db
    set MISSING=1
)

if %MISSING% EQU 1 (
    echo.
    echo ⚠️  ATENÇÃO: Alguns arquivos estão faltando!
    echo    Você precisa copiar os arquivos manualmente.
    echo    Consulte o guia GUIA_PASSO_A_PASSO.md
    echo.
) else (
    echo ✅ Todos os arquivos essenciais encontrados
    echo.
)

REM Finalização
echo ========================================
echo  ✅ Setup Concluído!
echo ========================================
echo.
echo Próximos passos:
echo.
echo 1. Copie os arquivos de código para as pastas corretas
echo    (Consulte GUIA_PASSO_A_PASSO.md - Parte 3)
echo.
echo 2. Execute o aplicativo:
echo    npm start
echo.
echo 3. Teste o atalho Ctrl+Alt+A
echo.
echo ========================================
echo.
pause